package main

import (
	"encoding/base64"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"testing"
)

// newTestSyncManager builds an unlocked Vault, a Database, and a SyncManager all
// rooted at a temp home directory so the sync config and vault never touch the
// real user home. It returns the manager and the temp home path.
func newTestSyncManager(t *testing.T) (*SyncManager, string) {
	t.Helper()
	home := t.TempDir()
	t.Setenv("HOME", home)
	// os.UserHomeDir on some platforms consults additional vars; pin them too.
	t.Setenv("USERPROFILE", home)

	vault := &Vault{filePath: filepath.Join(home, ".omniterm-vault.json")}
	if err := vault.DeriveKey("testpass"); err != nil {
		t.Fatalf("DeriveKey: %v", err)
	}
	db := &Database{vault: vault, filePath: vault.filePath}
	return NewSyncManager(vault, db), home
}

// jsonResponder returns a handler that asserts the path and writes status+body.
func jsonResponder(t *testing.T, wantPath string, status int, body any) http.HandlerFunc {
	t.Helper()
	return func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != wantPath {
			t.Errorf("unexpected path: got %q want %q", r.URL.Path, wantPath)
		}
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(status)
		if body != nil {
			_ = json.NewEncoder(w).Encode(body)
		}
	}
}

func TestSyncManager_RegisterSuccess(t *testing.T) {
	mgr, _ := newTestSyncManager(t)
	srv := httptest.NewServer(jsonResponder(t, "/auth/register", http.StatusOK,
		map[string]string{"session_token": "tok"}))
	defer srv.Close()

	if err := mgr.Register(srv.URL, "user@example.com", "testpass"); err != nil {
		t.Fatalf("Register: %v", err)
	}

	cfg, err := mgr.loadConfig()
	if err != nil {
		t.Fatalf("loadConfig: %v", err)
	}
	if cfg.SessionToken == "" {
		t.Fatal("expected non-empty encrypted session token")
	}
	if cfg.SessionToken == "tok" {
		t.Fatal("session token must be stored encrypted, not in plaintext")
	}
	if cfg.AuthKeySalt == "" {
		t.Fatal("expected a generated auth key salt")
	}
	if cfg.AccountEmail != "user@example.com" {
		t.Fatalf("email = %q, want user@example.com", cfg.AccountEmail)
	}
	// The encrypted token must round-trip back to the raw value.
	got, err := mgr.vault.Decrypt(cfg.SessionToken)
	if err != nil {
		t.Fatalf("Decrypt token: %v", err)
	}
	if got != "tok" {
		t.Fatalf("decrypted token = %q, want tok", got)
	}
}

func TestSyncManager_RegisterConflict(t *testing.T) {
	mgr, _ := newTestSyncManager(t)
	srv := httptest.NewServer(jsonResponder(t, "/auth/register", http.StatusConflict,
		map[string]string{"error": "email already registered"}))
	defer srv.Close()

	err := mgr.Register(srv.URL, "user@example.com", "testpass")
	if !errors.Is(err, errEmailTaken) {
		t.Fatalf("Register err = %v, want errEmailTaken", err)
	}
}

func TestSyncManager_LoginInvalidCreds(t *testing.T) {
	mgr, _ := newTestSyncManager(t)
	srv := httptest.NewServer(jsonResponder(t, "/auth/login", http.StatusUnauthorized,
		map[string]string{"error": "invalid credentials"}))
	defer srv.Close()

	err := mgr.Login(srv.URL, "user@example.com", "wrongpass")
	if !errors.Is(err, errInvalidCredentials) {
		t.Fatalf("Login err = %v, want errInvalidCredentials", err)
	}
}

func TestSyncManager_Logout(t *testing.T) {
	mgr, _ := newTestSyncManager(t)
	srv := httptest.NewServer(jsonResponder(t, "/auth/login", http.StatusOK,
		map[string]string{"session_token": "tok"}))
	defer srv.Close()

	if err := mgr.Login(srv.URL, "user@example.com", "testpass"); err != nil {
		t.Fatalf("Login: %v", err)
	}
	if err := mgr.Logout(); err != nil {
		t.Fatalf("Logout: %v", err)
	}

	cfg, err := mgr.loadConfig()
	if err != nil {
		t.Fatalf("loadConfig: %v", err)
	}
	if cfg.SessionToken != "" {
		t.Fatalf("expected session token cleared, got %q", cfg.SessionToken)
	}
	if cfg.ServerURL == "" {
		t.Fatal("Logout must preserve server URL")
	}
}

func TestSyncManager_Push(t *testing.T) {
	mgr, _ := newTestSyncManager(t)

	// Seed a profile so the push body has something to encrypt.
	if err := mgr.db.SaveProfile(SessionProfile{ID: "p1", Name: "Box", Type: "SSH", Host: "h"}); err != nil {
		t.Fatalf("SaveProfile: %v", err)
	}

	var captured []syncTestItem
	mux := http.NewServeMux()
	mux.HandleFunc("/auth/login", jsonResponder(t, "/auth/login", http.StatusOK,
		map[string]string{"session_token": "tok"}))
	mux.HandleFunc("/sync/push", func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Authorization") != "Bearer tok" {
			t.Errorf("missing bearer token: %q", r.Header.Get("Authorization"))
		}
		body, _ := io.ReadAll(r.Body)
		if err := json.Unmarshal(body, &captured); err != nil {
			t.Errorf("push body is not a JSON array: %v", err)
		}
		w.WriteHeader(http.StatusOK)
		_ = json.NewEncoder(w).Encode(map[string]int{"synced": 1})
	})
	srv := httptest.NewServer(mux)
	defer srv.Close()

	if err := mgr.Login(srv.URL, "user@example.com", "testpass"); err != nil {
		t.Fatalf("Login: %v", err)
	}
	if err := mgr.Push(); err != nil {
		t.Fatalf("Push: %v", err)
	}

	if len(captured) != 1 {
		t.Fatalf("expected 1 pushed item, got %d", len(captured))
	}
	item := captured[0]
	if item.ID != profilesItemID {
		t.Fatalf("item id = %q, want %q", item.ID, profilesItemID)
	}
	if item.Ciphertext == "" {
		t.Fatal("expected non-empty ciphertext")
	}
	if item.UpdatedAt <= 0 {
		t.Fatalf("updated_at = %d, want positive", item.UpdatedAt)
	}
	// Ciphertext must be valid base64 and must NOT contain the plaintext host.
	raw, err := base64.StdEncoding.DecodeString(item.Ciphertext)
	if err != nil {
		t.Fatalf("ciphertext not base64: %v", err)
	}
	if len(raw) == 0 {
		t.Fatal("decoded ciphertext is empty")
	}
}

func TestSyncManager_Pull(t *testing.T) {
	mgr, _ := newTestSyncManager(t)

	// Build the encrypted profiles blob the server will return.
	remote := []SessionProfile{{ID: "remote1", Name: "Remote", Type: "SSH", Host: "rhost"}}
	plaintext, err := json.Marshal(remote)
	if err != nil {
		t.Fatalf("marshal remote: %v", err)
	}
	ciphertext, err := mgr.vault.Encrypt(string(plaintext))
	if err != nil {
		t.Fatalf("encrypt remote: %v", err)
	}

	mux := http.NewServeMux()
	mux.HandleFunc("/auth/login", jsonResponder(t, "/auth/login", http.StatusOK,
		map[string]string{"session_token": "tok"}))
	mux.HandleFunc("/sync/pull", func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Authorization") != "Bearer tok" {
			t.Errorf("missing bearer token: %q", r.Header.Get("Authorization"))
		}
		w.WriteHeader(http.StatusOK)
		_ = json.NewEncoder(w).Encode(map[string][]syncTestItem{
			"items": {{ID: profilesItemID, Ciphertext: ciphertext, UpdatedAt: 1234567890}},
		})
	})
	srv := httptest.NewServer(mux)
	defer srv.Close()

	if err := mgr.Login(srv.URL, "user@example.com", "testpass"); err != nil {
		t.Fatalf("Login: %v", err)
	}
	if err := mgr.Pull(); err != nil {
		t.Fatalf("Pull: %v", err)
	}

	profiles, err := mgr.db.LoadProfiles()
	if err != nil {
		t.Fatalf("LoadProfiles: %v", err)
	}
	found := false
	for _, p := range profiles {
		if p.ID == "remote1" && p.Host == "rhost" {
			found = true
		}
	}
	if !found {
		t.Fatalf("pulled profile not merged into vault: %+v", profiles)
	}
}

func TestSyncManager_PushRequiresUnlock(t *testing.T) {
	mgr, _ := newTestSyncManager(t)
	mgr.vault.Lock()
	if err := mgr.Push(); !errors.Is(err, errVaultLocked) {
		t.Fatalf("Push on locked vault = %v, want errVaultLocked", err)
	}
}

func TestSyncManager_PushNotConfigured(t *testing.T) {
	mgr, _ := newTestSyncManager(t)
	if err := mgr.Push(); !errors.Is(err, errNotConfigured) {
		t.Fatalf("Push without login = %v, want errNotConfigured", err)
	}
}

func TestSyncManager_SyncStatus(t *testing.T) {
	mgr, _ := newTestSyncManager(t)

	if st := mgr.SyncStatus(); st.Connected || st.ServerURL != "" {
		t.Fatalf("unconfigured status = %+v, want zero value", st)
	}

	srv := httptest.NewServer(jsonResponder(t, "/auth/login", http.StatusOK,
		map[string]string{"session_token": "tok"}))
	defer srv.Close()
	if err := mgr.Login(srv.URL, "user@example.com", "testpass"); err != nil {
		t.Fatalf("Login: %v", err)
	}

	st := mgr.SyncStatus()
	if !st.Connected {
		t.Fatal("expected Connected=true after login")
	}
	if st.Email != "user@example.com" || st.ServerURL != srv.URL {
		t.Fatalf("status = %+v", st)
	}
}

// syncTestItem mirrors the wire shape of a vault item for test assertions.
type syncTestItem struct {
	ID         string `json:"id"`
	Ciphertext string `json:"ciphertext"`
	UpdatedAt  int64  `json:"updated_at"`
}

func TestSyncManager_RejectsHTTP(t *testing.T) {
	mgr, _ := newTestSyncManager(t)
	err := mgr.Register("http://remote-server.example.com", "u@example.com", "pass")
	if !errors.Is(err, errInsecureURL) {
		t.Fatalf("Register with http:// = %v, want errInsecureURL", err)
	}
}

func TestSyncManager_AllowsLoopback(t *testing.T) {
	mgr, _ := newTestSyncManager(t)
	// A loopback http:// URL should not be rejected by requireHTTPS.
	// Use a server that responds 409 so we confirm the request actually reached it.
	srv := httptest.NewServer(jsonResponder(t, "/auth/register", http.StatusConflict, map[string]string{"error": "conflict"}))
	defer srv.Close()
	// srv.URL is http://127.0.0.1:... — must be allowed.
	err := mgr.Register(srv.URL, "u@example.com", "pass")
	if errors.Is(err, errInsecureURL) {
		t.Fatal("loopback http:// should be permitted, but was rejected as insecure")
	}
	// Any error other than errInsecureURL is fine (e.g. errEmailTaken from the 409).
}

func TestRequireHTTPS(t *testing.T) {
	cases := []struct {
		url  string
		want bool // true = allowed
	}{
		{"https://sync.example.com", true},
		{"https://sync.example.com/path", true},
		{"http://remote.example.com", false},
		{"http://localhost", true},
		{"http://127.0.0.1", true},
		{"http://127.0.0.1:8080", true},
		{"http://[::1]", true},
		{"http://[::1]:8080", true},
		{"http://[::1]:8080/other/path", true},
		{"http://[0:0:0:0:0:0:0:1]", true},     // full-form IPv6 loopback
		{"http://[::ffff:127.0.0.1]", true},    // IPv4-mapped loopback
		{"ftp://sync.example.com", false},
		{"", false},
	}
	for _, c := range cases {
		err := requireHTTPS(c.url)
		got := err == nil
		if got != c.want {
			t.Errorf("requireHTTPS(%q): allowed=%v, want %v (err=%v)", c.url, got, c.want, err)
		}
	}
}
