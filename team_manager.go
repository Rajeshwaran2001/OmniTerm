package main

import (
	"context"
	"crypto/ed25519"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"sync"

	"golang.org/x/crypto/curve25519"
)

// teamContentKeyLen is the byte length of a team vault content key (256-bit).
const teamContentKeyLen = 32

// errTeamNoVaultKey is returned when the caller is not a member of any team
// vault, so no content key can be resolved.
var errTeamNoVaultKey = errors.New("no team vault content key available for this account")

// errInviteeUnknown is returned when an invitee's email has no account or no
// registered public key on the server.
var errInviteeUnknown = errors.New("user not found — they must connect to this server and register a key first")

// Team is the client-side view of a team (mirrors the server teamResponse).
type Team struct {
	ID        string `json:"id"`
	Name      string `json:"name"`
	OwnerID   string `json:"owner_id"`
	CreatedAt int64  `json:"created_at"`
}

// TeamMember is the client-side view of a team member.
type TeamMember struct {
	AccountID string `json:"account_id"`
	Role      string `json:"role"`
	PublicKey string `json:"public_key"` // base64
	JoinedAt  int64  `json:"joined_at"`
}

// AuditEvent is the client-side view of an audit log entry.
type AuditEvent struct {
	ID         string `json:"id"`
	TeamID     string `json:"team_id"`
	AccountID  string `json:"account_id"`
	Action     string `json:"action"`
	ResourceID string `json:"resource_id"`
	OccurredAt int64  `json:"occurred_at"`
}

// TeamVaultKey holds the decrypted content key for a team vault, kept in memory
// only — never persisted in plaintext. Key is 32 random bytes; TeamVaultID is
// the server-assigned vault ID. KeyVersion mirrors the server's
// content_key_version at the time this key was fetched; a mismatch on the next
// fetch signals that revocation has occurred and the cached key is stale.
type TeamVaultKey struct {
	TeamVaultID string `json:"team_vault_id"`
	Key         []byte `json:"-"` // never serialized to the frontend
	KeyVersion  int    `json:"-"` // content_key_version from the server at cache time
}

// TeamManager manages team operations against the sync server. All methods
// require the vault to be unlocked and sync to be configured. All cryptography
// (content-key wrapping/unwrapping) stays client-side: the server never receives
// an unwrapped content key.
type TeamManager struct {
	ctx   context.Context
	sm    *SyncManager // for session(), post(), get(), patch(), delete()
	db    *Database
	vault *Vault

	// teamKeys holds decrypted team vault content keys in memory, keyed by team
	// vault ID. Loaded lazily by GetTeamVaultKey and cleared on vault lock.
	mu       sync.Mutex
	teamKeys map[string]*TeamVaultKey
	// vaultLocked tracks whether the vault is logically locked; set under mu by
	// Lock() so GetTeamVaultKey cannot cache a new key after the lock completes.
	vaultLocked bool
}

// NewTeamManager constructs a TeamManager bound to the shared sync manager,
// database, and vault.
func NewTeamManager(sm *SyncManager, db *Database, v *Vault) *TeamManager {
	return &TeamManager{
		sm:       sm,
		db:       db,
		vault:    v,
		teamKeys: make(map[string]*TeamVaultKey),
	}
}

// startup stores the Wails context. Wired in main.go's OnStartup.
func (t *TeamManager) startup(ctx context.Context) {
	t.ctx = ctx
}

// ---------------------------------------------------------------------------
// Wails bindings
// ---------------------------------------------------------------------------

// CreateTeam creates a team owned by the caller and returns it. As a side
// effect it registers the caller's X25519 public key so future invitees can be
// resolved by email.
func (t *TeamManager) CreateTeam(name string) (Team, error) {
	if !t.vault.IsUnlocked() {
		return Team{}, errVaultLocked
	}
	cfg, token, err := t.sm.session()
	if err != nil {
		return Team{}, err
	}

	// Ensure the caller's public key is on the server so they can be invited
	// elsewhere and so other members can wrap keys to them. Best-effort but
	// surfaced: a failure here means later invites would silently miss them.
	if err := t.registerPublicKey(cfg, token); err != nil {
		return Team{}, fmt.Errorf("register public key: %w", err)
	}

	body, err := json.Marshal(map[string]string{"name": name})
	if err != nil {
		return Team{}, fmt.Errorf("marshal team: %w", err)
	}
	resp, err := t.sm.post(cfg.ServerURL+"/teams", token, body)
	if err != nil {
		return Team{}, fmt.Errorf("contact sync server: %w", err)
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode != http.StatusOK {
		return Team{}, fmt.Errorf("create team failed: %s", serverErrorMessage(resp))
	}

	var team Team
	if err := json.NewDecoder(resp.Body).Decode(&team); err != nil {
		return Team{}, fmt.Errorf("decode team: %w", err)
	}
	return team, nil
}

// GetTeams returns every team the caller belongs to.
func (t *TeamManager) GetTeams() ([]Team, error) {
	if !t.vault.IsUnlocked() {
		return nil, errVaultLocked
	}
	cfg, token, err := t.sm.session()
	if err != nil {
		return nil, err
	}
	resp, err := t.sm.get(cfg.ServerURL+"/teams", token)
	if err != nil {
		return nil, fmt.Errorf("contact sync server: %w", err)
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("list teams failed: %s", serverErrorMessage(resp))
	}
	var out struct {
		Teams []Team `json:"teams"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&out); err != nil {
		return nil, fmt.Errorf("decode teams: %w", err)
	}
	return out.Teams, nil
}

// DeleteTeam deletes a team (owner only, enforced server-side).
func (t *TeamManager) DeleteTeam(teamID string) error {
	if !t.vault.IsUnlocked() {
		return errVaultLocked
	}
	cfg, token, err := t.sm.session()
	if err != nil {
		return err
	}
	resp, err := t.sm.delete(cfg.ServerURL+"/teams/"+url.PathEscape(teamID), token)
	if err != nil {
		return fmt.Errorf("contact sync server: %w", err)
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode != http.StatusNoContent && resp.StatusCode != http.StatusOK {
		return fmt.Errorf("delete team failed: %s", serverErrorMessage(resp))
	}
	// Drop any cached keys for this team's vaults; they are gone server-side.
	t.evictTeamKeys(false)
	return nil
}

// InviteMember wraps the team's content key to the invitee's public key and adds
// them to the team. The invitee must already have registered a public key on the
// server (they must have connected to it first).
func (t *TeamManager) InviteMember(teamID, email, role string) error {
	if !t.vault.IsUnlocked() {
		return errVaultLocked
	}
	cfg, token, err := t.sm.session()
	if err != nil {
		return err
	}

	accountID, pubKey, err := t.lookupAccount(cfg, token, email)
	if err != nil {
		return err
	}

	vaultKey, err := t.GetTeamVaultKey(teamID)
	if err != nil {
		return fmt.Errorf("resolve team content key: %w", err)
	}
	if vaultKey == nil {
		return fmt.Errorf("invite member: %w", errTeamNoVaultKey)
	}

	wrapped, err := WrapKey(&pubKey, vaultKey.Key)
	if err != nil {
		return fmt.Errorf("wrap content key: %w", err)
	}
	defer zero(wrapped) // ciphertext of content key; wipe after encoding

	body, err := json.Marshal(map[string]string{
		"account_id":  accountID,
		"public_key":  base64.StdEncoding.EncodeToString(pubKey[:]),
		"wrapped_key": base64.StdEncoding.EncodeToString(wrapped),
		"role":        role,
	})
	if err != nil {
		return fmt.Errorf("marshal member: %w", err)
	}
	defer zero(body) // body carries the wrapped key

	resp, err := t.sm.post(cfg.ServerURL+"/teams/"+url.PathEscape(teamID)+"/members", token, body)
	if err != nil {
		return fmt.Errorf("contact sync server: %w", err)
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode != http.StatusNoContent && resp.StatusCode != http.StatusOK {
		return fmt.Errorf("invite member failed: %s", serverErrorMessage(resp))
	}
	return nil
}

// GetTeamMembers returns the members of a team.
func (t *TeamManager) GetTeamMembers(teamID string) ([]TeamMember, error) {
	if !t.vault.IsUnlocked() {
		return nil, errVaultLocked
	}
	cfg, token, err := t.sm.session()
	if err != nil {
		return nil, err
	}
	resp, err := t.sm.get(cfg.ServerURL+"/teams/"+url.PathEscape(teamID)+"/members", token)
	if err != nil {
		return nil, fmt.Errorf("contact sync server: %w", err)
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("list members failed: %s", serverErrorMessage(resp))
	}
	var out struct {
		Members []TeamMember `json:"members"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&out); err != nil {
		return nil, fmt.Errorf("decode members: %w", err)
	}
	return out.Members, nil
}

// RemoveMember removes a member from a team. After success it clears the cached
// team vault key: the server bumps the content-key version on revocation, so the
// client must re-fetch and re-wrap.
func (t *TeamManager) RemoveMember(teamID, memberID string) error {
	if !t.vault.IsUnlocked() {
		return errVaultLocked
	}
	cfg, token, err := t.sm.session()
	if err != nil {
		return err
	}
	resp, err := t.sm.delete(
		cfg.ServerURL+"/teams/"+url.PathEscape(teamID)+"/members/"+url.PathEscape(memberID),
		token,
	)
	if err != nil {
		return fmt.Errorf("contact sync server: %w", err)
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode != http.StatusNoContent && resp.StatusCode != http.StatusOK {
		return fmt.Errorf("remove member failed: %s", serverErrorMessage(resp))
	}
	t.evictTeamKeys(false)
	return nil
}

// UpdateMemberRole changes a member's role within a team.
func (t *TeamManager) UpdateMemberRole(teamID, memberID, role string) error {
	if !t.vault.IsUnlocked() {
		return errVaultLocked
	}
	cfg, token, err := t.sm.session()
	if err != nil {
		return err
	}
	body, err := json.Marshal(map[string]string{"role": role})
	if err != nil {
		return fmt.Errorf("marshal role: %w", err)
	}
	resp, err := t.sm.patch(
		cfg.ServerURL+"/teams/"+url.PathEscape(teamID)+"/members/"+url.PathEscape(memberID),
		token, body,
	)
	if err != nil {
		return fmt.Errorf("contact sync server: %w", err)
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode != http.StatusNoContent && resp.StatusCode != http.StatusOK {
		return fmt.Errorf("update member role failed: %s", serverErrorMessage(resp))
	}
	return nil
}

// GetAuditLog returns the team's audit events, newest first. Owner/admin only
// (enforced server-side). A non-positive limit lets the server apply its default.
func (t *TeamManager) GetAuditLog(teamID string, limit int) ([]AuditEvent, error) {
	if !t.vault.IsUnlocked() {
		return nil, errVaultLocked
	}
	cfg, token, err := t.sm.session()
	if err != nil {
		return nil, err
	}
	endpoint := cfg.ServerURL + "/teams/" + url.PathEscape(teamID) + "/audit"
	if limit > 0 {
		endpoint += "?limit=" + url.QueryEscape(fmt.Sprintf("%d", limit))
	}
	resp, err := t.sm.get(endpoint, token)
	if err != nil {
		return nil, fmt.Errorf("contact sync server: %w", err)
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("list audit failed: %s", serverErrorMessage(resp))
	}
	var out struct {
		Events []AuditEvent `json:"events"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&out); err != nil {
		return nil, fmt.Errorf("decode audit: %w", err)
	}
	return out.Events, nil
}

// GetTeamVaultKey resolves and caches the decrypted content key for the first
// vault of a team that the caller has a wrapped key for. Returns nil when the
// caller is not a member of any team vault (e.g. no vault exists yet).
func (t *TeamManager) GetTeamVaultKey(teamID string) (*TeamVaultKey, error) {
	if !t.vault.IsUnlocked() {
		return nil, errVaultLocked
	}
	cfg, token, err := t.sm.session()
	if err != nil {
		return nil, err
	}

	vaults, serverKeyVersion, err := t.listVaultIDsWithVersion(cfg, token, teamID)
	if err != nil {
		return nil, err
	}
	if len(vaults) == 0 {
		return nil, nil // no team vault exists yet
	}

	// The membership row holds one wrapped content key for the team's vault.
	// Associate it with the team's primary (newest) vault, which the server
	// returns first.
	vaultID := vaults[0]

	// Check the in-memory cache; evict if the server's content_key_version has
	// advanced (member revocation bumps it), so we re-fetch the new wrapped key.
	t.mu.Lock()
	if cached, ok := t.teamKeys[vaultID]; ok {
		if cached.KeyVersion >= serverKeyVersion {
			// Cache is current.
			t.mu.Unlock()
			return cached, nil
		}
		// Stale: the version was bumped (revocation). Evict and re-derive.
		zero(cached.Key)
		delete(t.teamKeys, vaultID)
	}
	t.mu.Unlock()

	priv, _, err := identityX25519(t.db)
	if err != nil {
		return nil, fmt.Errorf("derive identity key: %w", err)
	}
	defer zero(priv[:])

	myAccountID, err := t.accountID(cfg, token)
	if err != nil {
		return nil, err
	}

	wrapped, err := t.myWrappedKey(cfg, token, teamID, myAccountID)
	if err != nil {
		return nil, err
	}
	if wrapped == nil {
		return nil, nil // caller has no wrapped key for this team
	}
	key, err := UnwrapKey(&priv, wrapped)
	if err != nil {
		return nil, fmt.Errorf("unwrap content key: %w", err)
	}
	vk := &TeamVaultKey{TeamVaultID: vaultID, Key: key, KeyVersion: serverKeyVersion}
	t.mu.Lock()
	// Re-check under the lock: if the vault was locked while we were doing
	// network I/O and UnwrapKey, evictTeamKeys already ran and we must not
	// re-insert the now-stale plaintext key (HIGH-1 fix).
	if t.vaultLocked {
		t.mu.Unlock()
		zero(key)
		return nil, errVaultLocked
	}
	// Clear the lock flag — the vault is confirmed unlocked at insert time.
	t.vaultLocked = false
	t.teamKeys[vaultID] = vk
	t.mu.Unlock()
	return vk, nil
}

// RegisterPublicKey publishes the caller's X25519 public key to the server so
// they can be invited to teams. It is invoked automatically by CreateTeam, but
// clients should also call it once after Login/Register so they are discoverable.
func (t *TeamManager) RegisterPublicKey() error {
	if !t.vault.IsUnlocked() {
		return errVaultLocked
	}
	cfg, token, err := t.sm.session()
	if err != nil {
		return err
	}
	return t.registerPublicKey(cfg, token)
}

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

// registerPublicKey POSTs the caller's X25519 public key to the server.
func (t *TeamManager) registerPublicKey(cfg *SyncConfig, token string) error {
	priv, pub, err := identityX25519(t.db)
	if err != nil {
		return fmt.Errorf("derive identity key: %w", err)
	}
	defer zero(priv[:]) // zero long-term private scalar after use
	body, err := json.Marshal(map[string]string{
		"public_key": base64.StdEncoding.EncodeToString(pub[:]),
	})
	if err != nil {
		return fmt.Errorf("marshal public key: %w", err)
	}
	resp, err := t.sm.post(cfg.ServerURL+"/accounts/public-key", token, body)
	if err != nil {
		return fmt.Errorf("contact sync server: %w", err)
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode != http.StatusNoContent && resp.StatusCode != http.StatusOK {
		return fmt.Errorf("register public key failed: %s", serverErrorMessage(resp))
	}
	return nil
}

// lookupAccount resolves an email to its account ID and 32-byte X25519 public
// key. Returns errInviteeUnknown on 404.
func (t *TeamManager) lookupAccount(cfg *SyncConfig, token, email string) (string, [32]byte, error) {
	var pub [32]byte
	endpoint := cfg.ServerURL + "/accounts/lookup?email=" + url.QueryEscape(email)
	resp, err := t.sm.get(endpoint, token)
	if err != nil {
		return "", pub, fmt.Errorf("contact sync server: %w", err)
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode == http.StatusNotFound {
		return "", pub, errInviteeUnknown
	}
	if resp.StatusCode != http.StatusOK {
		return "", pub, fmt.Errorf("account lookup failed: %s", serverErrorMessage(resp))
	}
	var out struct {
		AccountID string `json:"account_id"`
		PublicKey string `json:"public_key"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&out); err != nil {
		return "", pub, fmt.Errorf("decode account lookup: %w", err)
	}
	raw, err := base64.StdEncoding.DecodeString(out.PublicKey)
	if err != nil {
		return "", pub, fmt.Errorf("decode invitee public key: %w", err)
	}
	if len(raw) != teamContentKeyLen {
		return "", pub, fmt.Errorf("invitee public key is not 32 bytes")
	}
	copy(pub[:], raw)
	return out.AccountID, pub, nil
}

// accountID returns the caller's own account ID, found by matching the caller's
// public key among the members of a team. Since the server has no "whoami"
// endpoint, the caller's identity is resolved via their registered public key.
// accountID resolves the caller's own account ID from the server session,
// avoiding reliance on the locally-cached email in the sync config (M-2 fix).
func (t *TeamManager) accountID(cfg *SyncConfig, token string) (string, error) {
	resp, err := t.sm.get(cfg.ServerURL+"/accounts/me", token)
	if err != nil {
		return "", fmt.Errorf("contact sync server: %w", err)
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode != http.StatusOK {
		return "", fmt.Errorf("resolve own account: %s", serverErrorMessage(resp))
	}
	var me struct {
		AccountID string `json:"account_id"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&me); err != nil {
		return "", fmt.Errorf("decode /accounts/me: %w", err)
	}
	if me.AccountID == "" {
		return "", fmt.Errorf("resolve own account: empty account_id")
	}
	return me.AccountID, nil
}

// listVaultIDsWithVersion returns the IDs of every vault belonging to a team
// and the content_key_version of the primary vault (the first one). The version
// is used by GetTeamVaultKey to detect revocation-driven staleness (HIGH-3 fix).
func (t *TeamManager) listVaultIDsWithVersion(cfg *SyncConfig, token, teamID string) (ids []string, primaryVersion int, err error) {
	resp, err := t.sm.get(cfg.ServerURL+"/teams/"+url.PathEscape(teamID)+"/vaults", token)
	if err != nil {
		return nil, 0, fmt.Errorf("contact sync server: %w", err)
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode != http.StatusOK {
		return nil, 0, fmt.Errorf("list vaults failed: %s", serverErrorMessage(resp))
	}
	var out struct {
		Vaults []struct {
			ID                string `json:"id"`
			ContentKeyVersion int    `json:"content_key_version"`
		} `json:"vaults"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&out); err != nil {
		return nil, 0, fmt.Errorf("decode vaults: %w", err)
	}
	result := make([]string, 0, len(out.Vaults))
	for _, v := range out.Vaults {
		result = append(result, v.ID)
	}
	version := 0
	if len(out.Vaults) > 0 {
		version = out.Vaults[0].ContentKeyVersion
	}
	return result, version, nil
}

// myWrappedKey fetches the caller's own wrapped content key (raw bytes) for a
// team via the dedicated members/{id}/key endpoint, or nil when the caller has
// no wrapped key. The member list deliberately omits wrapped keys (per-recipient
// metadata); the server only releases a member's key to that member.
func (t *TeamManager) myWrappedKey(cfg *SyncConfig, token, teamID, myAccountID string) ([]byte, error) {
	resp, err := t.sm.get(
		cfg.ServerURL+"/teams/"+url.PathEscape(teamID)+"/members/"+url.PathEscape(myAccountID)+"/key",
		token,
	)
	if err != nil {
		return nil, fmt.Errorf("contact sync server: %w", err)
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode == http.StatusNotFound {
		return nil, nil
	}
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("fetch wrapped key failed: %s", serverErrorMessage(resp))
	}
	var out struct {
		WrappedKey string `json:"wrapped_key"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&out); err != nil {
		return nil, fmt.Errorf("decode wrapped key: %w", err)
	}
	if out.WrappedKey == "" {
		return nil, nil
	}
	raw, err := base64.StdEncoding.DecodeString(out.WrappedKey)
	if err != nil {
		return nil, fmt.Errorf("decode wrapped key: %w", err)
	}
	return raw, nil
}

// evictTeamKeys clears all cached team vault keys, zeroing the key bytes first.
// If markLocked is true it also sets vaultLocked so concurrent GetTeamVaultKey
// calls cannot re-insert a key after the eviction completes (HIGH-1 fix).
func (t *TeamManager) evictTeamKeys(markLocked bool) {
	t.mu.Lock()
	defer t.mu.Unlock()
	if markLocked {
		t.vaultLocked = true
	}
	for id, vk := range t.teamKeys {
		if vk != nil {
			zero(vk.Key)
		}
		delete(t.teamKeys, id)
	}
}

// Lock clears all in-memory team content keys and marks the manager as locked
// so that in-flight GetTeamVaultKey calls cannot re-cache a key after this
// returns. Wired to the vault-lock flow via vault.OnLock.
func (t *TeamManager) Lock() {
	t.evictTeamKeys(true)
}

// identityX25519 derives an X25519 keypair from the vault's Ed25519 identity key.
// The Ed25519 private-key seed (the first 32 bytes of the stored private key) is
// used directly as the X25519 scalar; both are 32 random bytes. This is the
// standard seed-reuse approach used by libsodium and Signal.
func identityX25519(db *Database) (priv, pub [32]byte, err error) {
	kp, err := db.GetOrCreateIdentityKey()
	if err != nil {
		return priv, pub, fmt.Errorf("load identity key: %w", err)
	}
	raw, err := base64.StdEncoding.DecodeString(kp.PrivateKey)
	if err != nil {
		return priv, pub, fmt.Errorf("decode identity private key: %w", err)
	}
	// ed25519.GenerateKey stores a 64-byte private key whose first 32 bytes are
	// the seed; accept either the 64-byte private key or a bare 32-byte seed.
	switch len(raw) {
	case ed25519.PrivateKeySize: // 64
		copy(priv[:], raw[:32])
	case ed25519.SeedSize: // 32
		copy(priv[:], raw)
	default:
		return priv, pub, fmt.Errorf("unexpected identity private key length %d", len(raw))
	}
	curve25519.ScalarBaseMult(&pub, &priv)
	return priv, pub, nil
}
