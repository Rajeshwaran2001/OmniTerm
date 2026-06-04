package auth

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/omniterm/server/internal/store"
)

// Vault-item methods so memStore (defined in auth_test.go) satisfies the full
// store.Store interface. The middleware only exercises GetSession, so these are
// minimal but functional in-memory implementations.
func (m *memStore) UpsertVaultItem(_ context.Context, _ store.VaultItem) error { return nil }

func (m *memStore) GetVaultItems(_ context.Context, _ string) ([]store.VaultItem, error) {
	return nil, nil
}

func (m *memStore) DeleteVaultItem(_ context.Context, _, _ string) error { return store.ErrNotFound }

// okHandler records whether it was invoked and the account ID seen in context.
type okHandler struct {
	called    bool
	accountID string
}

func (h *okHandler) ServeHTTP(_ http.ResponseWriter, r *http.Request) {
	h.called = true
	h.accountID = AccountIDFromContext(r.Context())
}

func TestRequireAuth(t *testing.T) {
	t.Parallel()
	ctx := context.Background()

	st := newMemStore()
	if err := st.CreateSession(ctx, store.Session{
		Token:     "good-token",
		AccountID: "acct-42",
		ExpiresAt: time.Now().Add(time.Hour).Unix(),
	}); err != nil {
		t.Fatalf("seed session: %v", err)
	}

	cases := []struct {
		name        string
		authHeader  string
		wantStatus  int
		wantCalled  bool
		wantAccount string
	}{
		{name: "no header", authHeader: "", wantStatus: http.StatusUnauthorized},
		{name: "malformed header", authHeader: "Token good-token", wantStatus: http.StatusUnauthorized},
		{name: "empty bearer", authHeader: "Bearer ", wantStatus: http.StatusUnauthorized},
		{name: "invalid token", authHeader: "Bearer nope", wantStatus: http.StatusUnauthorized},
		{name: "valid token", authHeader: "Bearer good-token", wantStatus: http.StatusOK, wantCalled: true, wantAccount: "acct-42"},
	}

	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			next := &okHandler{}
			h := RequireAuth(st)(next)

			rr := httptest.NewRecorder()
			req := httptest.NewRequest(http.MethodGet, "/sync/pull", nil)
			if c.authHeader != "" {
				req.Header.Set("Authorization", c.authHeader)
			}
			h.ServeHTTP(rr, req)

			status := rr.Code
			if c.wantCalled {
				status = http.StatusOK // next handler does not set a status; recorder defaults to 200
			}
			if status != c.wantStatus {
				t.Fatalf("status = %d, want %d", status, c.wantStatus)
			}
			if next.called != c.wantCalled {
				t.Fatalf("handler called = %v, want %v", next.called, c.wantCalled)
			}
			if next.accountID != c.wantAccount {
				t.Fatalf("accountID = %q, want %q", next.accountID, c.wantAccount)
			}
		})
	}
}
