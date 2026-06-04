package server

import (
	"bytes"
	"context"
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
	mu       sync.Mutex
	accounts map[string]store.Account
	sessions map[string]store.Session
}

func newMemStore() *memStore {
	return &memStore{
		accounts: make(map[string]store.Account),
		sessions: make(map[string]store.Session),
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
