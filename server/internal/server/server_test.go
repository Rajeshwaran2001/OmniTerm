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
)

// memStore mirrors the in-memory store used in the auth tests, scoped to the
// HTTP-level tests here.
type memStore struct {
	mu         sync.Mutex
	accounts   map[string]store.Account
	sessions   map[string]store.Session
	vaultItems map[string]store.VaultItem // keyed by accountID|id
}

func newMemStore() *memStore {
	return &memStore{
		accounts:   make(map[string]store.Account),
		sessions:   make(map[string]store.Session),
		vaultItems: make(map[string]store.VaultItem),
	}
}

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

// registerAndToken registers an account and returns its session token.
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
