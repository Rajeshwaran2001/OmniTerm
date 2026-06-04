package auth

import (
	"context"
	"errors"
	"sync"
	"testing"
	"time"

	"github.com/omniterm/server/internal/store"
)

// memStore is an in-memory store.Store for tests.
type memStore struct {
	mu       sync.Mutex
	accounts map[string]store.Account // keyed by email
	sessions map[string]store.Session // keyed by token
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
	if _, ok := m.accounts[a.Email]; ok {
		return errors.New("duplicate email")
	}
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

func (m *memStore) Close() error { return nil }

func TestRegister(t *testing.T) {
	t.Parallel()
	ctx := context.Background()
	st := newMemStore()

	token, err := Register(ctx, st, "User@Example.com", "auth-key-123")
	if err != nil {
		t.Fatalf("Register: unexpected error: %v", err)
	}
	if token == "" {
		t.Fatal("Register: expected non-empty session token")
	}

	// Email should be normalized to lower-case on persistence.
	acct, err := st.GetAccountByEmail(ctx, "user@example.com")
	if err != nil {
		t.Fatalf("GetAccountByEmail: %v", err)
	}
	// The stored hash must not equal the raw auth key.
	if string(acct.AuthKeyHash) == "auth-key-123" {
		t.Fatal("auth key stored in plaintext")
	}
	if len(acct.AuthKeySalt) != saltLen {
		t.Fatalf("salt length = %d, want %d", len(acct.AuthKeySalt), saltLen)
	}

	// A valid session must exist for the token.
	if _, err := st.GetSession(ctx, token); err != nil {
		t.Fatalf("session not persisted: %v", err)
	}
}

func TestRegisterInvalidEmail(t *testing.T) {
	t.Parallel()
	ctx := context.Background()
	st := newMemStore()

	cases := []string{"", "no-at-sign", "   "}
	for _, email := range cases {
		if _, err := Register(ctx, st, email, "k"); !errors.Is(err, ErrInvalidEmail) {
			t.Fatalf("Register(%q): err = %v, want ErrInvalidEmail", email, err)
		}
	}
}

func TestRegisterDuplicateEmail(t *testing.T) {
	t.Parallel()
	ctx := context.Background()
	st := newMemStore()

	if _, err := Register(ctx, st, "dup@example.com", "k1"); err != nil {
		t.Fatalf("first Register: %v", err)
	}
	// Same email, different case, should still collide.
	if _, err := Register(ctx, st, "DUP@example.com", "k2"); !errors.Is(err, ErrEmailTaken) {
		t.Fatalf("second Register: err = %v, want ErrEmailTaken", err)
	}
}

func TestLogin(t *testing.T) {
	t.Parallel()
	ctx := context.Background()
	st := newMemStore()

	if _, err := Register(ctx, st, "login@example.com", "correct-key"); err != nil {
		t.Fatalf("Register: %v", err)
	}

	token, err := Login(ctx, st, "login@example.com", "correct-key")
	if err != nil {
		t.Fatalf("Login: unexpected error: %v", err)
	}
	if token == "" {
		t.Fatal("Login: expected non-empty session token")
	}
	if _, err := st.GetSession(ctx, token); err != nil {
		t.Fatalf("login session not persisted: %v", err)
	}
}

func TestLoginBadCredentials(t *testing.T) {
	t.Parallel()
	ctx := context.Background()
	st := newMemStore()

	if _, err := Register(ctx, st, "real@example.com", "the-key"); err != nil {
		t.Fatalf("Register: %v", err)
	}

	cases := []struct {
		name, email, key string
	}{
		{"wrong key", "real@example.com", "wrong-key"},
		{"unknown email", "ghost@example.com", "the-key"},
		{"malformed email", "not-an-email", "the-key"},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			if _, err := Login(ctx, st, c.email, c.key); !errors.Is(err, ErrInvalidCredentials) {
				t.Fatalf("Login: err = %v, want ErrInvalidCredentials", err)
			}
		})
	}
}

// TestLoginUnknownEmailDoesArgon2Work verifies that the unknown-email path
// performs real Argon2id work (H-1 fix) instead of returning immediately.
// This guards against timing-oracle regressions that would allow email
// enumeration by response latency.
func TestLoginUnknownEmailDoesArgon2Work(t *testing.T) {
	t.Parallel()
	ctx := context.Background()
	st := newMemStore()

	start := time.Now()
	_, err := Login(ctx, st, "nobody@example.com", "any-key")
	elapsed := time.Since(start)

	if !errors.Is(err, ErrInvalidCredentials) {
		t.Fatalf("expected ErrInvalidCredentials, got: %v", err)
	}
	// Argon2id with time=2 mem=32MiB should take at least a few ms.
	// 5ms is a conservative lower bound that any real Argon2id run will exceed.
	if elapsed < 5*time.Millisecond {
		t.Fatalf("unknown-email path returned in %v — Argon2id work not performed (timing oracle risk)", elapsed)
	}
}
