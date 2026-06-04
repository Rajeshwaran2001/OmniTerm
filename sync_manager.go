package main

import (
	"bytes"
	"context"
	"crypto/rand"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"time"

	"golang.org/x/crypto/argon2"
)

// authKeyContext is the domain-separation label prepended to the password before
// deriving the auth key. It guarantees the auth key and the vault encryption key
// are independent Argon2id outputs even though they share the same password.
const authKeyContext = "omniterm-auth:"

// syncConfigFileName is the on-disk name of the sync config, stored in the user
// home directory alongside the vault.
const syncConfigFileName = ".omniterm-sync.json"

// syncHTTPTimeout bounds every request to the optional sync server.
const syncHTTPTimeout = 30 * time.Second

// profilesItemID is the fixed vault-item key under which the encrypted profile
// blob is pushed to and pulled from the server.
const profilesItemID = "profiles"

// Sentinel errors returned by SyncManager. They are wrapped with %w at the call
// sites so callers can match them with errors.Is.
var (
	errEmailTaken         = errors.New("email already registered on this server")
	errInvalidCredentials = errors.New("invalid email or password")
	errNotConfigured      = errors.New("sync not configured — call Register or Login first")
	errVaultLocked        = errors.New("vault is locked — unlock before syncing")
	errInsecureURL        = errors.New("sync server URL must use https:// (http:// is not permitted)")
)

// SyncConfig is persisted to ~/.omniterm-sync.json (alongside the vault).
// It holds the server URL, the auth key salt, and the cached session token
// (encrypted with the vault key via the existing Vault.Encrypt).
type SyncConfig struct {
	ServerURL    string `json:"server_url"`
	AuthKeySalt  string `json:"auth_key_salt"` // base64(16-byte random salt)
	SessionToken string `json:"session_token"` // Vault.Encrypt(raw_token) — empty if not logged in
	AccountEmail string `json:"account_email"`
	LastSyncAt   int64  `json:"last_sync_at"` // unix seconds; 0 if never
}

// SyncStatus is the value returned to the frontend describing the current sync
// connection. It is derived purely from the on-disk config; no network call.
type SyncStatus struct {
	Connected  bool   `json:"connected"`
	Email      string `json:"email"`
	ServerURL  string `json:"server_url"`
	LastSyncAt int64  `json:"last_sync_at"` // unix seconds; 0 if never
}

// SyncManager manages the optional connection to an OmniTerm sync server.
// It is bound to Wails so the frontend can call Register/Login/Logout/Push/Pull.
//
// All cryptography stays client-side: the server only ever receives the auth key
// (proof of identity) and ciphertext blobs already encrypted by the vault. The
// client works fully offline; sync calls fail cleanly without touching the vault.
type SyncManager struct {
	ctx    context.Context
	vault  *Vault    // for Encrypt/Decrypt of the session token and profile blob
	db     *Database // for reading profiles to push / writing pulled profiles
	client *http.Client
}

// NewSyncManager constructs a SyncManager bound to the shared vault and database.
func NewSyncManager(v *Vault, db *Database) *SyncManager {
	return &SyncManager{
		vault:  v,
		db:     db,
		client: &http.Client{Timeout: syncHTTPTimeout},
	}
}

// startup stores the Wails context. Must be wired manually in main.go's
// OnStartup alongside the other managers (see package documentation in the PR).
func (s *SyncManager) startup(ctx context.Context) {
	s.ctx = ctx
}

// Register creates a new account on the sync server and caches the session token.
// It derives the auth key from the password via the key split, never sending the
// vault encryption key. On 409 it returns errEmailTaken.
func (s *SyncManager) Register(serverURL, email, password string) error {
	return s.authenticate(serverURL, email, password, "/auth/register")
}

// Login authenticates against an existing account and caches the session token.
// On 401 it returns errInvalidCredentials.
func (s *SyncManager) Login(serverURL, email, password string) error {
	return s.authenticate(serverURL, email, password, "/auth/login")
}

// requireHTTPS rejects any serverURL whose scheme is not "https". A loopback
// address (localhost / 127.0.0.1 / ::1) may use http for local dev only.
func requireHTTPS(serverURL string) error {
	lower := strings.ToLower(strings.TrimSpace(serverURL))
	if strings.HasPrefix(lower, "https://") {
		return nil
	}
	if rest, ok := strings.CutPrefix(lower, "http://"); ok {
		host := rest
		host = strings.SplitN(host, "/", 2)[0] // drop path
		// Strip port: for IPv6 [::1]:port, keep the bracket form for comparison.
		if strings.HasPrefix(host, "[") {
			// bracket IPv6: [::1] or [::1]:port
			end := strings.Index(host, "]")
			if end > 0 {
				host = host[:end+1] // keep "[::1]"
			}
		} else {
			host = strings.SplitN(host, ":", 2)[0] // strip optional port for IPv4/hostname
		}
		if host == "localhost" || host == "127.0.0.1" || host == "[::1]" {
			return nil // allow plaintext on loopback for self-host dev
		}
		return errInsecureURL
	}
	return errInsecureURL
}

// authenticate performs the shared register/login flow against the given path.
func (s *SyncManager) authenticate(serverURL, email, password, path string) error {
	if !s.vault.IsUnlocked() {
		return errVaultLocked
	}
	if err := requireHTTPS(serverURL); err != nil {
		return err
	}

	cfg, err := s.loadConfig()
	if err != nil {
		return fmt.Errorf("load sync config: %w", err)
	}

	authSalt, err := ensureAuthSalt(cfg)
	if err != nil {
		return fmt.Errorf("auth salt: %w", err)
	}

	authKey := deriveAuthKey(password, authSalt)
	defer zero(authKey)

	body, err := json.Marshal(map[string]string{
		"email":    email,
		"auth_key": base64.StdEncoding.EncodeToString(authKey),
	})
	if err != nil {
		return fmt.Errorf("marshal credentials: %w", err)
	}
	defer zero(body) // wipe the body (contains base64 auth key) after the call

	resp, err := s.post(serverURL+path, "", body)
	if err != nil {
		return fmt.Errorf("contact sync server: %w", err)
	}
	defer func() { _ = resp.Body.Close() }()

	switch resp.StatusCode {
	case http.StatusOK:
		// proceed
	case http.StatusConflict:
		return errEmailTaken
	case http.StatusUnauthorized:
		return errInvalidCredentials
	default:
		return fmt.Errorf("sync server error: %s", serverErrorMessage(resp))
	}

	var sr struct {
		SessionToken string `json:"session_token"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&sr); err != nil {
		return fmt.Errorf("decode session response: %w", err)
	}
	if sr.SessionToken == "" {
		return errors.New("sync server returned an empty session token")
	}

	encToken, err := s.vault.Encrypt(sr.SessionToken)
	if err != nil {
		return fmt.Errorf("encrypt session token: %w", err)
	}

	cfg.ServerURL = serverURL
	cfg.AccountEmail = email
	cfg.SessionToken = encToken
	if err := s.saveConfig(cfg); err != nil {
		return fmt.Errorf("save sync config: %w", err)
	}
	return nil
}

// Logout clears the cached session token. It does not call the server (no
// server-side session-invalidation endpoint exists yet).
func (s *SyncManager) Logout() error {
	cfg, err := s.loadConfig()
	if err != nil {
		return fmt.Errorf("load sync config: %w", err)
	}
	cfg.SessionToken = ""
	if err := s.saveConfig(cfg); err != nil {
		return fmt.Errorf("save sync config: %w", err)
	}
	return nil
}

// Push encrypts every local profile with the vault key and uploads the single
// "profiles" blob. The server cannot decrypt it. The local vault is never
// modified by Push.
func (s *SyncManager) Push() error {
	if !s.vault.IsUnlocked() {
		return errVaultLocked
	}

	cfg, token, err := s.session()
	if err != nil {
		return err
	}

	profiles, err := s.db.LoadProfiles()
	if err != nil {
		return fmt.Errorf("load profiles: %w", err)
	}

	plaintext, err := json.Marshal(profiles)
	if err != nil {
		return fmt.Errorf("marshal profiles: %w", err)
	}

	ciphertext, err := s.vault.Encrypt(string(plaintext))
	if err != nil {
		return fmt.Errorf("encrypt profiles: %w", err)
	}

	items := []map[string]any{{
		"id":         profilesItemID,
		"ciphertext": ciphertext,
		"updated_at": time.Now().Unix(),
	}}
	body, err := json.Marshal(items)
	if err != nil {
		return fmt.Errorf("marshal push body: %w", err)
	}

	resp, err := s.post(cfg.ServerURL+"/sync/push", token, body)
	if err != nil {
		return fmt.Errorf("contact sync server: %w", err)
	}
	defer func() { _ = resp.Body.Close() }()

	if resp.StatusCode != http.StatusOK {
		return fmt.Errorf("sync push failed: %s", serverErrorMessage(resp))
	}

	cfg.LastSyncAt = time.Now().Unix()
	if err := s.saveConfig(cfg); err != nil {
		return fmt.Errorf("save sync config: %w", err)
	}
	return nil
}

// Pull downloads the encrypted profile blob, decrypts it with the vault key, and
// merges it into the local vault (upsert by ID, keeping local-only profiles).
func (s *SyncManager) Pull() error {
	if !s.vault.IsUnlocked() {
		return errVaultLocked
	}

	cfg, token, err := s.session()
	if err != nil {
		return err
	}

	resp, err := s.get(cfg.ServerURL+"/sync/pull", token)
	if err != nil {
		return fmt.Errorf("contact sync server: %w", err)
	}
	defer func() { _ = resp.Body.Close() }()

	if resp.StatusCode != http.StatusOK {
		return fmt.Errorf("sync pull failed: %s", serverErrorMessage(resp))
	}

	var pr struct {
		Items []struct {
			ID         string `json:"id"`
			Ciphertext string `json:"ciphertext"`
			UpdatedAt  int64  `json:"updated_at"`
		} `json:"items"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&pr); err != nil {
		return fmt.Errorf("decode pull response: %w", err)
	}

	for _, item := range pr.Items {
		if item.ID != profilesItemID {
			continue
		}
		plaintext, err := s.vault.Decrypt(item.Ciphertext)
		if err != nil {
			return fmt.Errorf("decrypt pulled profiles: %w", err)
		}
		var remote []SessionProfile
		if err := json.Unmarshal([]byte(plaintext), &remote); err != nil {
			return fmt.Errorf("unmarshal pulled profiles: %w", err)
		}
		if err := s.mergeProfiles(remote); err != nil {
			return fmt.Errorf("merge pulled profiles: %w", err)
		}
	}

	cfg.LastSyncAt = time.Now().Unix()
	if err := s.saveConfig(cfg); err != nil {
		return fmt.Errorf("save sync config: %w", err)
	}
	return nil
}

// SyncStatus reports the current connection state from the on-disk config. It
// makes no network call and returns a zero value when sync is not configured.
func (s *SyncManager) SyncStatus() SyncStatus {
	cfg, err := s.loadConfig()
	if err != nil || cfg.ServerURL == "" {
		return SyncStatus{}
	}
	return SyncStatus{
		Connected:  cfg.SessionToken != "",
		Email:      cfg.AccountEmail,
		ServerURL:  cfg.ServerURL,
		LastSyncAt: cfg.LastSyncAt,
	}
}

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

// session loads the config and decrypts the cached session token. A decrypt
// failure (vault re-keyed or corrupt entry) is treated as "not logged in".
func (s *SyncManager) session() (*SyncConfig, string, error) {
	cfg, err := s.loadConfig()
	if err != nil {
		return nil, "", fmt.Errorf("load sync config: %w", err)
	}
	if cfg.ServerURL == "" || cfg.SessionToken == "" {
		return nil, "", errNotConfigured
	}
	// Re-validate the stored URL so a hand-edited config can't downgrade to HTTP.
	if err := requireHTTPS(cfg.ServerURL); err != nil {
		return nil, "", fmt.Errorf("stored server URL is insecure: %w", err)
	}
	token, err := s.vault.Decrypt(cfg.SessionToken)
	if err != nil || token == "" {
		return nil, "", errNotConfigured
	}
	return cfg, token, nil
}

// mergeProfiles upserts each remote profile into the vault by ID, leaving
// local-only profiles untouched.
func (s *SyncManager) mergeProfiles(remote []SessionProfile) error {
	for _, p := range remote {
		if err := s.db.SaveProfile(p); err != nil {
			return fmt.Errorf("save profile %q: %w", p.ID, err)
		}
	}
	return nil
}

// post issues a JSON POST, optionally with a Bearer token.
func (s *SyncManager) post(url, token string, body []byte) (*http.Response, error) {
	req, err := http.NewRequestWithContext(s.requestContext(), http.MethodPost, url, bytes.NewReader(body))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Content-Type", "application/json")
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	return s.client.Do(req)
}

// get issues a GET with a Bearer token.
func (s *SyncManager) get(url, token string) (*http.Response, error) {
	req, err := http.NewRequestWithContext(s.requestContext(), http.MethodGet, url, nil)
	if err != nil {
		return nil, err
	}
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	return s.client.Do(req)
}

// patch issues a JSON PATCH with a Bearer token.
func (s *SyncManager) patch(url, token string, body []byte) (*http.Response, error) {
	req, err := http.NewRequestWithContext(s.requestContext(), http.MethodPatch, url, bytes.NewReader(body))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Content-Type", "application/json")
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	return s.client.Do(req)
}

// delete issues a DELETE with a Bearer token.
func (s *SyncManager) delete(url, token string) (*http.Response, error) {
	req, err := http.NewRequestWithContext(s.requestContext(), http.MethodDelete, url, nil)
	if err != nil {
		return nil, err
	}
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	return s.client.Do(req)
}

// requestContext returns the manager context when set, otherwise a background
// context (e.g. in unit tests where startup is not invoked).
func (s *SyncManager) requestContext() context.Context {
	if s.ctx != nil {
		return s.ctx
	}
	return context.Background()
}

// configPath returns the absolute path of the sync config file.
func (s *SyncManager) configPath() (string, error) {
	home, err := os.UserHomeDir()
	if err != nil {
		return "", fmt.Errorf("resolve home dir: %w", err)
	}
	return filepath.Join(home, syncConfigFileName), nil
}

// loadConfig reads and parses the sync config. A missing file yields a fresh
// empty config (sync not yet set up).
func (s *SyncManager) loadConfig() (*SyncConfig, error) {
	path, err := s.configPath()
	if err != nil {
		return nil, err
	}
	raw, err := os.ReadFile(path)
	if err != nil {
		if os.IsNotExist(err) {
			return &SyncConfig{}, nil
		}
		return nil, fmt.Errorf("read sync config: %w", err)
	}
	var cfg SyncConfig
	if err := json.Unmarshal(raw, &cfg); err != nil {
		return nil, fmt.Errorf("parse sync config: %w", err)
	}
	return &cfg, nil
}

// saveConfig atomically persists the sync config (temp file + rename, 0600).
func (s *SyncManager) saveConfig(cfg *SyncConfig) error {
	path, err := s.configPath()
	if err != nil {
		return err
	}
	out, err := json.MarshalIndent(cfg, "", "  ")
	if err != nil {
		return fmt.Errorf("marshal sync config: %w", err)
	}
	tmp, err := os.CreateTemp(filepath.Dir(path), syncConfigFileName+".tmp-*")
	if err != nil {
		return fmt.Errorf("create temp config: %w", err)
	}
	tmpName := tmp.Name()
	if _, err := tmp.Write(out); err != nil {
		_ = tmp.Close()
		_ = os.Remove(tmpName)
		return fmt.Errorf("write temp config: %w", err)
	}
	if err := tmp.Chmod(0600); err != nil {
		_ = tmp.Close()
		_ = os.Remove(tmpName)
		return fmt.Errorf("chmod temp config: %w", err)
	}
	if err := tmp.Close(); err != nil {
		_ = os.Remove(tmpName)
		return fmt.Errorf("close temp config: %w", err)
	}
	if err := os.Rename(tmpName, path); err != nil {
		_ = os.Remove(tmpName)
		return fmt.Errorf("rename temp config: %w", err)
	}
	return nil
}

// ensureAuthSalt returns the config's auth-key salt, generating and storing a
// fresh 16-byte random salt on first use.
func ensureAuthSalt(cfg *SyncConfig) ([]byte, error) {
	if cfg.AuthKeySalt != "" {
		salt, err := base64.StdEncoding.DecodeString(cfg.AuthKeySalt)
		if err != nil {
			return nil, fmt.Errorf("decode auth salt: %w", err)
		}
		if len(salt) == saltLen {
			return salt, nil
		}
	}
	salt := make([]byte, saltLen)
	if _, err := io.ReadFull(rand.Reader, salt); err != nil {
		return nil, fmt.Errorf("generate auth salt: %w", err)
	}
	cfg.AuthKeySalt = base64.StdEncoding.EncodeToString(salt)
	return salt, nil
}

// deriveAuthKey derives the server auth key from the master password using
// Argon2id with the same parameters as the vault, but with the password prefixed
// by authKeyContext for domain separation. This is an independent key from the
// vault encryption key.
func deriveAuthKey(password string, authSalt []byte) []byte {
	return argon2.IDKey(
		[]byte(authKeyContext+password), authSalt,
		argon2Time, argon2Memory, argon2Threads, argon2KeyLen,
	)
}

// serverErrorMessage extracts the server's JSON {"error":...} message, falling
// back to the status code. It never returns request secrets.
func serverErrorMessage(resp *http.Response) string {
	raw, err := io.ReadAll(io.LimitReader(resp.Body, 4096))
	if err == nil {
		var er struct {
			Error string `json:"error"`
		}
		if json.Unmarshal(raw, &er) == nil && er.Error != "" {
			return er.Error
		}
		if msg := strings.TrimSpace(string(raw)); msg != "" {
			return msg
		}
	}
	return resp.Status
}

// zero overwrites a byte slice in place to clear key material from memory.
func zero(b []byte) {
	for i := range b {
		b[i] = 0
	}
}
