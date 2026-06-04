package server

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"

	"github.com/omniterm/server/internal/store"
	"github.com/omniterm/server/internal/store/sqlite"
)

// memStore mirrors the in-memory store used in the auth tests, scoped to the
// HTTP-level tests here.
type memStore struct {
	mu          sync.Mutex
	accounts    map[string]store.Account
	sessions    map[string]store.Session
	vaultItems  map[string]store.VaultItem  // keyed by accountID|id
	teams       map[string]store.Team       // keyed by teamID
	members     map[string]store.TeamMember // keyed by teamID|accountID
	teamVaults  map[string]store.TeamVault  // keyed by vaultID
	auditEvents []store.AuditEvent
}

func newMemStore() *memStore {
	return &memStore{
		accounts:   make(map[string]store.Account),
		sessions:   make(map[string]store.Session),
		vaultItems: make(map[string]store.VaultItem),
		teams:      make(map[string]store.Team),
		members:    make(map[string]store.TeamMember),
		teamVaults: make(map[string]store.TeamVault),
	}
}

func memberKey(teamID, accountID string) string { return teamID + "|" + accountID }

func (m *memStore) CreateAccount(_ context.Context, a store.Account) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.accounts[a.Email] = a
	return nil
}

func (m *memStore) GetAccountByEmail(_ context.Context, email string) (store.Account, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	a, ok := m.accounts[email]
	if !ok {
		return store.Account{}, store.ErrNotFound
	}
	return a, nil
}

func (m *memStore) GetAccountByID(_ context.Context, id string) (store.Account, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	for _, a := range m.accounts {
		if a.ID == id {
			return a, nil
		}
	}
	return store.Account{}, store.ErrNotFound
}

func (m *memStore) SetAccountPublicKey(_ context.Context, accountID string, pubKey []byte) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	for email, a := range m.accounts {
		if a.ID == accountID {
			a.PublicKey = pubKey
			m.accounts[email] = a
			return nil
		}
	}
	return store.ErrNotFound
}

func (m *memStore) CreateSession(_ context.Context, s store.Session) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.sessions[s.Token] = s
	return nil
}

func (m *memStore) GetSession(_ context.Context, token string) (store.Session, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	s, ok := m.sessions[token]
	if !ok {
		return store.Session{}, store.ErrNotFound
	}
	return s, nil
}

func (m *memStore) DeleteSession(_ context.Context, token string) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	delete(m.sessions, token)
	return nil
}

func vaultKey(accountID, id string) string { return accountID + "|" + id }

func (m *memStore) UpsertVaultItem(_ context.Context, item store.VaultItem) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.vaultItems[vaultKey(item.AccountID, item.ID)] = item
	return nil
}

func (m *memStore) GetVaultItems(_ context.Context, accountID string) ([]store.VaultItem, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	var items []store.VaultItem
	for _, it := range m.vaultItems {
		if it.AccountID == accountID {
			items = append(items, it)
		}
	}
	return items, nil
}

func (m *memStore) DeleteVaultItem(_ context.Context, id, accountID string) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	key := vaultKey(accountID, id)
	if _, ok := m.vaultItems[key]; !ok {
		return store.ErrNotFound
	}
	delete(m.vaultItems, key)
	return nil
}

func (m *memStore) CreateTeam(_ context.Context, t store.Team) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.teams[t.ID] = t
	return nil
}

func (m *memStore) GetTeam(_ context.Context, teamID string) (store.Team, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	t, ok := m.teams[teamID]
	if !ok {
		return store.Team{}, store.ErrNotFound
	}
	return t, nil
}

func (m *memStore) DeleteTeam(_ context.Context, teamID string) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	if _, ok := m.teams[teamID]; !ok {
		return store.ErrNotFound
	}
	delete(m.teams, teamID)
	for k, mem := range m.members {
		if mem.TeamID == teamID {
			delete(m.members, k)
		}
	}
	for k, v := range m.teamVaults {
		if v.TeamID == teamID {
			delete(m.teamVaults, k)
		}
	}
	return nil
}

func (m *memStore) ListTeams(_ context.Context, accountID string) ([]store.Team, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	var teams []store.Team
	for _, mem := range m.members {
		if mem.AccountID == accountID {
			if t, ok := m.teams[mem.TeamID]; ok {
				teams = append(teams, t)
			}
		}
	}
	return teams, nil
}

func (m *memStore) AddTeamMember(_ context.Context, mem store.TeamMember) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.members[memberKey(mem.TeamID, mem.AccountID)] = mem
	return nil
}

func (m *memStore) GetTeamMember(_ context.Context, teamID, accountID string) (store.TeamMember, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	mem, ok := m.members[memberKey(teamID, accountID)]
	if !ok {
		return store.TeamMember{}, store.ErrNotFound
	}
	return mem, nil
}

func (m *memStore) UpdateTeamMemberRole(_ context.Context, teamID, accountID string, role store.Role) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	key := memberKey(teamID, accountID)
	mem, ok := m.members[key]
	if !ok {
		return store.ErrNotFound
	}
	mem.Role = role
	m.members[key] = mem
	return nil
}

func (m *memStore) RemoveTeamMember(_ context.Context, teamID, accountID string) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	key := memberKey(teamID, accountID)
	if _, ok := m.members[key]; !ok {
		return store.ErrNotFound
	}
	delete(m.members, key)
	return nil
}

func (m *memStore) ListTeamMembers(_ context.Context, teamID string) ([]store.TeamMember, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	var members []store.TeamMember
	for _, mem := range m.members {
		if mem.TeamID == teamID {
			members = append(members, mem)
		}
	}
	return members, nil
}

func (m *memStore) CreateTeamVault(_ context.Context, v store.TeamVault) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	if v.ContentKeyVersion == 0 {
		v.ContentKeyVersion = 1
	}
	m.teamVaults[v.ID] = v
	return nil
}

func (m *memStore) GetTeamVault(_ context.Context, vaultID string) (store.TeamVault, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	v, ok := m.teamVaults[vaultID]
	if !ok {
		return store.TeamVault{}, store.ErrNotFound
	}
	return v, nil
}

func (m *memStore) ListTeamVaults(_ context.Context, teamID string) ([]store.TeamVault, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	var vaults []store.TeamVault
	for _, v := range m.teamVaults {
		if v.TeamID == teamID {
			vaults = append(vaults, v)
		}
	}
	return vaults, nil
}

func (m *memStore) IncrementVaultKeyVersion(_ context.Context, vaultID string) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	v, ok := m.teamVaults[vaultID]
	if !ok {
		return store.ErrNotFound
	}
	v.ContentKeyVersion++
	m.teamVaults[vaultID] = v
	return nil
}

func (m *memStore) AppendAuditEvent(_ context.Context, e store.AuditEvent) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.auditEvents = append(m.auditEvents, e)
	return nil
}

func (m *memStore) ListAuditEvents(_ context.Context, teamID string, limit int) ([]store.AuditEvent, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if limit <= 0 {
		limit = 100
	}
	var events []store.AuditEvent
	// Newest first: iterate the append-ordered slice in reverse.
	for i := len(m.auditEvents) - 1; i >= 0; i-- {
		if m.auditEvents[i].TeamID == teamID {
			events = append(events, m.auditEvents[i])
			if len(events) >= limit {
				break
			}
		}
	}
	return events, nil
}

func (m *memStore) Close() error { return nil }

func newTestServer() http.Handler {
	return New(newMemStore()).Handler()
}

func TestHealth(t *testing.T) {
	t.Parallel()
	rr := httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodGet, "/health", nil)
	newTestServer().ServeHTTP(rr, req)

	if rr.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200", rr.Code)
	}
	var body map[string]string
	if err := json.Unmarshal(rr.Body.Bytes(), &body); err != nil {
		t.Fatalf("decode: %v", err)
	}
	if body["status"] != "ok" || body["version"] != Version {
		t.Fatalf("unexpected health body: %v", body)
	}
}

func postJSON(t *testing.T, h http.Handler, path, body string) *httptest.ResponseRecorder {
	t.Helper()
	rr := httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodPost, path, bytes.NewBufferString(body))
	req.Header.Set("Content-Type", "application/json")
	h.ServeHTTP(rr, req)
	return rr
}

func TestRegisterAndLoginFlow(t *testing.T) {
	t.Parallel()
	h := newTestServer()

	rr := postJSON(t, h, "/auth/register", `{"email":"flow@example.com","auth_key":"k"}`)
	if rr.Code != http.StatusOK {
		t.Fatalf("register status = %d, body = %s", rr.Code, rr.Body.String())
	}
	var reg sessionResponse
	if err := json.Unmarshal(rr.Body.Bytes(), &reg); err != nil || reg.SessionToken == "" {
		t.Fatalf("register response: %v err=%v", rr.Body.String(), err)
	}

	rr = postJSON(t, h, "/auth/login", `{"email":"flow@example.com","auth_key":"k"}`)
	if rr.Code != http.StatusOK {
		t.Fatalf("login status = %d, body = %s", rr.Code, rr.Body.String())
	}
}

func TestRegisterDuplicateConflict(t *testing.T) {
	t.Parallel()
	h := newTestServer()
	body := `{"email":"dup@example.com","auth_key":"k"}`
	if rr := postJSON(t, h, "/auth/register", body); rr.Code != http.StatusOK {
		t.Fatalf("first register status = %d", rr.Code)
	}
	if rr := postJSON(t, h, "/auth/register", body); rr.Code != http.StatusConflict {
		t.Fatalf("duplicate register status = %d, want 409", rr.Code)
	}
}

func TestLoginBadCredentialsUnauthorized(t *testing.T) {
	t.Parallel()
	h := newTestServer()
	rr := postJSON(t, h, "/auth/login", `{"email":"nobody@example.com","auth_key":"k"}`)
	if rr.Code != http.StatusUnauthorized {
		t.Fatalf("status = %d, want 401", rr.Code)
	}
}

func TestBadRequests(t *testing.T) {
	t.Parallel()
	h := newTestServer()
	cases := []struct {
		name, body string
	}{
		{"empty body", ``},
		{"missing fields", `{}`},
		{"invalid email", `{"email":"no-at","auth_key":"k"}`},
		{"unknown field", `{"email":"a@b.c","auth_key":"k","extra":1}`},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			rr := postJSON(t, h, "/auth/register", c.body)
			if rr.Code != http.StatusBadRequest {
				t.Fatalf("status = %d, want 400 (body=%s)", rr.Code, rr.Body.String())
			}
		})
	}
}

func TestBodyTooLarge(t *testing.T) {
	t.Parallel()
	h := newTestServer()
	big := strings.Repeat("a", maxBodyBytes+1)
	rr := postJSON(t, h, "/auth/register", `{"email":"a@b.c","auth_key":"`+big+`"}`)
	if rr.Code != http.StatusBadRequest {
		t.Fatalf("status = %d, want 400 for oversized body", rr.Code)
	}
}

// registerAndToken registers an account, registers its public key (so it can
// be invited to teams), and returns its session token.
func registerAndToken(t *testing.T, h http.Handler, email string) string {
	t.Helper()
	rr := postJSON(t, h, "/auth/register", `{"email":"`+email+`","auth_key":"k"}`)
	if rr.Code != http.StatusOK {
		t.Fatalf("register status = %d, body = %s", rr.Code, rr.Body.String())
	}
	var reg sessionResponse
	if err := json.Unmarshal(rr.Body.Bytes(), &reg); err != nil {
		t.Fatalf("decode token: %v", err)
	}
	// Register the account's public key so it can be invited as a team member.
	// The test uses a fixed key (validPubKey) for simplicity.
	pkBody := `{"public_key":"` + validPubKey() + `"}`
	rr2 := doReq(t, h, http.MethodPost, "/accounts/public-key", reg.SessionToken, pkBody)
	if rr2.Code != http.StatusNoContent {
		t.Fatalf("register public key status = %d, body = %s", rr2.Code, rr2.Body.String())
	}
	return reg.SessionToken
}

// registerRawToken registers an account WITHOUT registering its public key.
// Use this when testing paths that require a key-less account.
func registerRawToken(t *testing.T, h http.Handler, email string) string {
	t.Helper()
	rr := postJSON(t, h, "/auth/register", `{"email":"`+email+`","auth_key":"k"}`)
	if rr.Code != http.StatusOK {
		t.Fatalf("register status = %d, body = %s", rr.Code, rr.Body.String())
	}
	var reg sessionResponse
	if err := json.Unmarshal(rr.Body.Bytes(), &reg); err != nil {
		t.Fatalf("decode token: %v", err)
	}
	return reg.SessionToken
}

// doReq issues a request with an optional Bearer token.
func doReq(t *testing.T, h http.Handler, method, path, token, body string) *httptest.ResponseRecorder {
	t.Helper()
	rr := httptest.NewRecorder()
	req := httptest.NewRequest(method, path, bytes.NewBufferString(body))
	req.Header.Set("Content-Type", "application/json")
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	h.ServeHTTP(rr, req)
	return rr
}

func TestSyncPushRequiresAuth(t *testing.T) {
	t.Parallel()
	h := newTestServer()
	rr := doReq(t, h, http.MethodPost, "/sync/push", "", `[]`)
	if rr.Code != http.StatusUnauthorized {
		t.Fatalf("status = %d, want 401", rr.Code)
	}
}

func TestSyncPushPullDeleteFlow(t *testing.T) {
	t.Parallel()
	h := newTestServer()
	token := registerAndToken(t, h, "sync@example.com")

	ct := base64.StdEncoding.EncodeToString([]byte("opaque-ciphertext"))
	pushBody := `[{"id":"item-1","ciphertext":"` + ct + `","updated_at":1234567890}]`
	rr := doReq(t, h, http.MethodPost, "/sync/push", token, pushBody)
	if rr.Code != http.StatusOK {
		t.Fatalf("push status = %d, body = %s", rr.Code, rr.Body.String())
	}
	var pushResp struct {
		Synced int `json:"synced"`
	}
	if err := json.Unmarshal(rr.Body.Bytes(), &pushResp); err != nil || pushResp.Synced != 1 {
		t.Fatalf("push resp = %s err = %v", rr.Body.String(), err)
	}

	rr = doReq(t, h, http.MethodGet, "/sync/pull", token, "")
	if rr.Code != http.StatusOK {
		t.Fatalf("pull status = %d, body = %s", rr.Code, rr.Body.String())
	}
	var pullResp struct {
		Items []struct {
			ID         string `json:"id"`
			Ciphertext string `json:"ciphertext"`
			UpdatedAt  int64  `json:"updated_at"`
		} `json:"items"`
	}
	if err := json.Unmarshal(rr.Body.Bytes(), &pullResp); err != nil {
		t.Fatalf("decode pull: %v", err)
	}
	if len(pullResp.Items) != 1 || pullResp.Items[0].ID != "item-1" ||
		pullResp.Items[0].Ciphertext != ct || pullResp.Items[0].UpdatedAt != 1234567890 {
		t.Fatalf("unexpected pull items: %+v", pullResp.Items)
	}

	rr = doReq(t, h, http.MethodDelete, "/sync/items/item-1", token, "")
	if rr.Code != http.StatusNoContent {
		t.Fatalf("delete status = %d, want 204", rr.Code)
	}

	rr = doReq(t, h, http.MethodGet, "/sync/pull", token, "")
	if err := json.Unmarshal(rr.Body.Bytes(), &pullResp); err != nil {
		t.Fatalf("decode pull after delete: %v", err)
	}
	if len(pullResp.Items) != 0 {
		t.Fatalf("items after delete = %+v, want empty", pullResp.Items)
	}
}

func TestSyncDeleteNotFound(t *testing.T) {
	t.Parallel()
	h := newTestServer()
	token := registerAndToken(t, h, "del404@example.com")
	rr := doReq(t, h, http.MethodDelete, "/sync/items/does-not-exist", token, "")
	if rr.Code != http.StatusNotFound {
		t.Fatalf("status = %d, want 404", rr.Code)
	}
}

func TestSyncPushBodyTooLarge(t *testing.T) {
	t.Parallel()
	h := newTestServer()
	token := registerAndToken(t, h, "big@example.com")
	big := strings.Repeat("a", maxSyncBodyBytes+1024)
	rr := doReq(t, h, http.MethodPost, "/sync/push", token,
		`[{"id":"x","ciphertext":"`+big+`","updated_at":1}]`)
	if rr.Code != http.StatusRequestEntityTooLarge && rr.Code != http.StatusBadRequest {
		t.Fatalf("status = %d, want 413 or 400 for oversized body", rr.Code)
	}
}

// --- Phase 7: team tests -------------------------------------------------

// teamTestServer returns a handler plus the backing memStore so tests can read
// or seed team state and look up account IDs from issued sessions.
func teamTestServer() (http.Handler, *memStore) {
	st := newMemStore()
	return New(st).Handler(), st
}

// newSQLiteTestServer creates a server backed by a real SQLite store (with FK
// enforcement) for tests that require database-level constraint validation.
func newSQLiteTestServer(t *testing.T) http.Handler {
	t.Helper()
	st, err := sqlite.Open(t.TempDir() + "/test.db")
	if err != nil {
		t.Fatalf("open sqlite: %v", err)
	}
	t.Cleanup(func() { _ = st.Close() })
	return New(st).Handler()
}

// registerAndTokenOn registers and returns a session token on any http.Handler.
func registerAndTokenOn(t *testing.T, h http.Handler, email string) string {
	t.Helper()
	rr := postJSON(t, h, "/auth/register", `{"email":"`+email+`","auth_key":"k"}`)
	if rr.Code != http.StatusOK {
		t.Fatalf("register status = %d, body = %s", rr.Code, rr.Body.String())
	}
	var reg sessionResponse
	if err := json.Unmarshal(rr.Body.Bytes(), &reg); err != nil {
		t.Fatalf("decode token: %v", err)
	}
	return reg.SessionToken
}

// accountIDForToken finds the account ID associated with a session token.
func accountIDForToken(t *testing.T, st *memStore, token string) string {
	t.Helper()
	st.mu.Lock()
	defer st.mu.Unlock()
	sess, ok := st.sessions[token]
	if !ok {
		t.Fatalf("no session for token")
	}
	return sess.AccountID
}

// validPubKey is a base64-encoded 32-byte X25519 public key for member tests.
func validPubKey() string {
	return base64.StdEncoding.EncodeToString(bytes.Repeat([]byte{7}, x25519KeyLen))
}

// createTeam registers and creates a team, returning the team ID.
func createTeam(t *testing.T, h http.Handler, token, name string) string {
	t.Helper()
	rr := doReq(t, h, http.MethodPost, "/teams", token, `{"name":"`+name+`"}`)
	if rr.Code != http.StatusOK {
		t.Fatalf("create team status = %d, body = %s", rr.Code, rr.Body.String())
	}
	var resp teamResponse
	if err := json.Unmarshal(rr.Body.Bytes(), &resp); err != nil {
		t.Fatalf("decode team: %v", err)
	}
	return resp.ID
}

func TestCreateTeamWithAuth(t *testing.T) {
	t.Parallel()
	h, _ := teamTestServer()
	token := registerAndToken(t, h, "owner@example.com")
	rr := doReq(t, h, http.MethodPost, "/teams", token, `{"name":"Acme"}`)
	if rr.Code != http.StatusOK {
		t.Fatalf("status = %d, body = %s", rr.Code, rr.Body.String())
	}
	var resp teamResponse
	if err := json.Unmarshal(rr.Body.Bytes(), &resp); err != nil || resp.ID == "" || resp.Name != "Acme" {
		t.Fatalf("unexpected team response: %s err=%v", rr.Body.String(), err)
	}
}

func TestCreateTeamWithoutAuth(t *testing.T) {
	t.Parallel()
	h, _ := teamTestServer()
	rr := doReq(t, h, http.MethodPost, "/teams", "", `{"name":"Acme"}`)
	if rr.Code != http.StatusUnauthorized {
		t.Fatalf("status = %d, want 401", rr.Code)
	}
}

func TestAddMemberByNonMemberForbidden(t *testing.T) {
	t.Parallel()
	h, _ := teamTestServer()
	ownerTok := registerAndToken(t, h, "own@example.com")
	teamID := createTeam(t, h, ownerTok, "Acme")

	outsiderTok := registerAndToken(t, h, "out@example.com")
	body := `{"account_id":"someone","public_key":"` + validPubKey() + `","wrapped_key":"` +
		base64.StdEncoding.EncodeToString([]byte("wrapped")) + `"}`
	rr := doReq(t, h, http.MethodPost, "/teams/"+teamID+"/members", outsiderTok, body)
	if rr.Code != http.StatusForbidden {
		t.Fatalf("status = %d, want 403", rr.Code)
	}
}

func TestAddMemberInvalidPublicKeyLength(t *testing.T) {
	t.Parallel()
	h, _ := teamTestServer()
	ownerTok := registerAndToken(t, h, "own2@example.com")
	teamID := createTeam(t, h, ownerTok, "Acme")

	badKey := base64.StdEncoding.EncodeToString([]byte("too-short"))
	body := `{"account_id":"someone","public_key":"` + badKey + `","wrapped_key":"` +
		base64.StdEncoding.EncodeToString([]byte("wrapped")) + `"}`
	rr := doReq(t, h, http.MethodPost, "/teams/"+teamID+"/members", ownerTok, body)
	if rr.Code != http.StatusBadRequest {
		t.Fatalf("status = %d, want 400", rr.Code)
	}
}

func TestUpdateMemberRoleSelfEscalationForbidden(t *testing.T) {
	t.Parallel()
	h, st := teamTestServer()
	// An admin tries to escalate another member to owner — beyond the admin's
	// own role. CanManageRole rejects this with 403.
	ownerTok := registerAndToken(t, h, "owner3@example.com")
	teamID := createTeam(t, h, ownerTok, "Acme")

	adminTok := registerAndToken(t, h, "admin3@example.com")
	adminID := accountIDForToken(t, st, adminTok)
	// Owner adds the admin.
	addBody := `{"account_id":"` + adminID + `","public_key":"` + validPubKey() +
		`","wrapped_key":"` + base64.StdEncoding.EncodeToString([]byte("w")) + `","role":"admin"}`
	if rr := doReq(t, h, http.MethodPost, "/teams/"+teamID+"/members", ownerTok, addBody); rr.Code != http.StatusNoContent {
		t.Fatalf("add admin status = %d, body = %s", rr.Code, rr.Body.String())
	}

	memberTok := registerAndToken(t, h, "mem3@example.com")
	memberID := accountIDForToken(t, st, memberTok)
	memBody := `{"account_id":"` + memberID + `","public_key":"` + validPubKey() +
		`","wrapped_key":"` + base64.StdEncoding.EncodeToString([]byte("w")) + `","role":"member"}`
	if rr := doReq(t, h, http.MethodPost, "/teams/"+teamID+"/members", ownerTok, memBody); rr.Code != http.StatusNoContent {
		t.Fatalf("add member status = %d", rr.Code)
	}

	// Admin attempts to promote member to owner (escalation beyond admin).
	rr := doReq(t, h, http.MethodPatch, "/teams/"+teamID+"/members/"+memberID, adminTok, `{"role":"owner"}`)
	if rr.Code != http.StatusForbidden {
		t.Fatalf("status = %d, want 403", rr.Code)
	}
}

func TestRemoveLastOwnerConflict(t *testing.T) {
	t.Parallel()
	h, st := teamTestServer()
	ownerTok := registerAndToken(t, h, "soleowner@example.com")
	teamID := createTeam(t, h, ownerTok, "Acme")
	ownerID := accountIDForToken(t, st, ownerTok)

	rr := doReq(t, h, http.MethodDelete, "/teams/"+teamID+"/members/"+ownerID, ownerTok, "")
	if rr.Code != http.StatusConflict {
		t.Fatalf("status = %d, want 409", rr.Code)
	}
}

func TestListAuditByNonAdminForbidden(t *testing.T) {
	t.Parallel()
	h, st := teamTestServer()
	ownerTok := registerAndToken(t, h, "auditowner@example.com")
	teamID := createTeam(t, h, ownerTok, "Acme")

	memberTok := registerAndToken(t, h, "auditmember@example.com")
	memberID := accountIDForToken(t, st, memberTok)
	addBody := `{"account_id":"` + memberID + `","public_key":"` + validPubKey() +
		`","wrapped_key":"` + base64.StdEncoding.EncodeToString([]byte("w")) + `","role":"member"}`
	if rr := doReq(t, h, http.MethodPost, "/teams/"+teamID+"/members", ownerTok, addBody); rr.Code != http.StatusNoContent {
		t.Fatalf("add member status = %d", rr.Code)
	}

	rr := doReq(t, h, http.MethodGet, "/teams/"+teamID+"/audit", memberTok, "")
	if rr.Code != http.StatusForbidden {
		t.Fatalf("status = %d, want 403", rr.Code)
	}
}

func TestDeleteTeamByNonOwnerForbidden(t *testing.T) {
	t.Parallel()
	h, st := teamTestServer()
	ownerTok := registerAndToken(t, h, "delowner@example.com")
	teamID := createTeam(t, h, ownerTok, "Acme")

	adminTok := registerAndToken(t, h, "deladmin@example.com")
	adminID := accountIDForToken(t, st, adminTok)
	addBody := `{"account_id":"` + adminID + `","public_key":"` + validPubKey() +
		`","wrapped_key":"` + base64.StdEncoding.EncodeToString([]byte("w")) + `","role":"admin"}`
	if rr := doReq(t, h, http.MethodPost, "/teams/"+teamID+"/members", ownerTok, addBody); rr.Code != http.StatusNoContent {
		t.Fatalf("add admin status = %d", rr.Code)
	}

	rr := doReq(t, h, http.MethodDelete, "/teams/"+teamID, adminTok, "")
	if rr.Code != http.StatusForbidden {
		t.Fatalf("status = %d, want 403", rr.Code)
	}
}

// TestUpdateMemberRolePeerDemotionForbidden verifies H-1: an admin may not
// demote a peer admin or an owner, even to a role within the admin's own range.
func TestUpdateMemberRolePeerDemotionForbidden(t *testing.T) {
	t.Parallel()
	h, st := teamTestServer()

	ownerTok := registerAndToken(t, h, "peerowner@example.com")
	teamID := createTeam(t, h, ownerTok, "Acme")

	// Add two admins.
	admin1Tok := registerAndToken(t, h, "peeradmin1@example.com")
	admin1ID := accountIDForToken(t, st, admin1Tok)
	admin2Tok := registerAndToken(t, h, "peeradmin2@example.com")
	admin2ID := accountIDForToken(t, st, admin2Tok)

	for _, id := range []string{admin1ID, admin2ID} {
		body := `{"account_id":"` + id + `","public_key":"` + validPubKey() +
			`","wrapped_key":"` + base64.StdEncoding.EncodeToString([]byte("w")) + `","role":"admin"}`
		if rr := doReq(t, h, http.MethodPost, "/teams/"+teamID+"/members", ownerTok, body); rr.Code != http.StatusNoContent {
			t.Fatalf("add admin %s status = %d, body = %s", id, rr.Code, rr.Body.String())
		}
	}

	// admin1 tries to demote admin2 (peer) → must be 403.
	rr := doReq(t, h, http.MethodPatch, "/teams/"+teamID+"/members/"+admin2ID, admin1Tok, `{"role":"member"}`)
	if rr.Code != http.StatusForbidden {
		t.Fatalf("peer demotion: status = %d, want 403", rr.Code)
	}

	// admin1 tries to demote the owner → must be 403.
	ownerID := accountIDForToken(t, st, ownerTok)
	rr = doReq(t, h, http.MethodPatch, "/teams/"+teamID+"/members/"+ownerID, admin1Tok, `{"role":"member"}`)
	if rr.Code != http.StatusForbidden {
		t.Fatalf("owner demotion by admin: status = %d, want 403", rr.Code)
	}
}

// TestAddMemberUnknownAccountIDRejected verifies H-2 (FK enforcement):
// adding a member with a non-existent account_id must fail, not silently
// inject a phantom public key into the team's key-distribution list.
func TestAddMemberUnknownAccountIDRejected(t *testing.T) {
	t.Parallel()
	// This test uses a real SQLite store (with FK enforcement) to exercise the
	// database constraint. The in-memory memStore does not enforce FKs.
	h := newSQLiteTestServer(t)

	ownerTok := registerAndTokenOn(t, h, "fkowner@example.com")
	teamID := createTeam(t, h, ownerTok, "Acme")

	body := `{"account_id":"nonexistent-uuid","public_key":"` + validPubKey() +
		`","wrapped_key":"` + base64.StdEncoding.EncodeToString([]byte("w")) + `"}`
	rr := doReq(t, h, http.MethodPost, "/teams/"+teamID+"/members", ownerTok, body)
	if rr.Code == http.StatusNoContent {
		t.Fatalf("expected non-2xx for unknown account_id, got 204")
	}
}

// --- Phase 7: account public-key directory tests -------------------------

// TestAccountPublicKeyRoundTrip verifies a client can register its X25519
// public key and another authenticated client can resolve it by email.
func TestAccountPublicKeyRoundTrip(t *testing.T) {
	t.Parallel()
	h := newTestServer()
	tok := registerAndToken(t, h, "pk@example.com")

	rr := doReq(t, h, http.MethodPost, "/accounts/public-key", tok,
		`{"public_key":"`+validPubKey()+`"}`)
	if rr.Code != http.StatusNoContent {
		t.Fatalf("set key status = %d, body = %s", rr.Code, rr.Body.String())
	}

	inviterTok := registerAndToken(t, h, "inviter@example.com")
	rr = doReq(t, h, http.MethodGet, "/accounts/lookup?email=pk@example.com", inviterTok, "")
	if rr.Code != http.StatusOK {
		t.Fatalf("lookup status = %d, body = %s", rr.Code, rr.Body.String())
	}
	var out accountLookupResponse
	if err := json.Unmarshal(rr.Body.Bytes(), &out); err != nil {
		t.Fatalf("decode lookup: %v", err)
	}
	if out.AccountID == "" {
		t.Fatal("lookup returned empty account_id")
	}
	if out.PublicKey != validPubKey() {
		t.Fatalf("lookup public_key = %q, want %q", out.PublicKey, validPubKey())
	}
}

// TestAccountLookupRequiresAuth ensures the directory is not anonymously
// queryable.
func TestAccountLookupRequiresAuth(t *testing.T) {
	t.Parallel()
	h := newTestServer()
	rr := doReq(t, h, http.MethodGet, "/accounts/lookup?email=x@example.com", "", "")
	if rr.Code != http.StatusUnauthorized {
		t.Fatalf("status = %d, want 401", rr.Code)
	}
}

// TestAccountLookupUnknownEmail returns 404 for an unknown email, and also for
// an account that has not yet registered a public key (indistinguishable).
func TestAccountLookupUnknownEmail(t *testing.T) {
	t.Parallel()
	h := newTestServer()
	tok := registerAndToken(t, h, "known@example.com")

	rr := doReq(t, h, http.MethodGet, "/accounts/lookup?email=ghost@example.com", tok, "")
	if rr.Code != http.StatusNotFound {
		t.Fatalf("unknown email status = %d, want 404", rr.Code)
	}

	// Registered but no public key yet -> also 404. Use a fresh account that
// has NOT had its public key registered (bypassing the registerAndToken helper).
tok2 := registerRawToken(t, h, "nokey@example.com")
	rr = doReq(t, h, http.MethodGet, "/accounts/lookup?email=nokey@example.com", tok2, "")
	if rr.Code != http.StatusNotFound {
		t.Fatalf("no-key status = %d, want 404", rr.Code)
	}
}

// TestSetPublicKeyRejectsBadLength enforces the 32-byte X25519 size.
func TestSetPublicKeyRejectsBadLength(t *testing.T) {
	t.Parallel()
	h := newTestServer()
	tok := registerAndToken(t, h, "badkey@example.com")
	short := base64.StdEncoding.EncodeToString([]byte("too-short"))
	rr := doReq(t, h, http.MethodPost, "/accounts/public-key", tok,
		`{"public_key":"`+short+`"}`)
	if rr.Code != http.StatusBadRequest {
		t.Fatalf("status = %d, want 400", rr.Code)
	}
}

// TestGetMemberWrappedKeyOwnOnly verifies a member can read only their own
// wrapped key, never another member's.
func TestGetMemberWrappedKeyOwnOnly(t *testing.T) {
	t.Parallel()
	h := newSQLiteTestServer(t)

	ownerTok := registerAndTokenOn(t, h, "wkowner@example.com")
	teamID := createTeam(t, h, ownerTok, "Acme")

	// Register the invitee and capture their account ID via lookup.
	inviteeTok := registerAndTokenOn(t, h, "wkinvitee@example.com")
	if rr := doReq(t, h, http.MethodPost, "/accounts/public-key", inviteeTok,
		`{"public_key":"`+validPubKey()+`"}`); rr.Code != http.StatusNoContent {
		t.Fatalf("invitee set key status = %d", rr.Code)
	}
	rr := doReq(t, h, http.MethodGet, "/accounts/lookup?email=wkinvitee@example.com", ownerTok, "")
	var look accountLookupResponse
	if err := json.Unmarshal(rr.Body.Bytes(), &look); err != nil {
		t.Fatalf("decode lookup: %v", err)
	}

	wrapped := base64.StdEncoding.EncodeToString(bytes.Repeat([]byte{9}, 80))
	addBody := `{"account_id":"` + look.AccountID + `","public_key":"` + validPubKey() +
		`","wrapped_key":"` + wrapped + `","role":"member"}`
	if rr := doReq(t, h, http.MethodPost, "/teams/"+teamID+"/members", ownerTok, addBody); rr.Code != http.StatusNoContent {
		t.Fatalf("add member status = %d, body = %s", rr.Code, rr.Body.String())
	}

	// Invitee fetches their own key: 200.
	rr = doReq(t, h, http.MethodGet, "/teams/"+teamID+"/members/"+look.AccountID+"/key", inviteeTok, "")
	if rr.Code != http.StatusOK {
		t.Fatalf("own key status = %d, body = %s", rr.Code, rr.Body.String())
	}
	var keyResp struct {
		WrappedKey string `json:"wrapped_key"`
	}
	if err := json.Unmarshal(rr.Body.Bytes(), &keyResp); err != nil || keyResp.WrappedKey != wrapped {
		t.Fatalf("own key resp = %s err = %v", rr.Body.String(), err)
	}

	// Owner tries to fetch the invitee's key: 403 (own-only).
	rr = doReq(t, h, http.MethodGet, "/teams/"+teamID+"/members/"+look.AccountID+"/key", ownerTok, "")
	if rr.Code != http.StatusForbidden {
		t.Fatalf("cross-member key status = %d, want 403", rr.Code)
	}
}
