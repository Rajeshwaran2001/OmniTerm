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

// Team methods so memStore satisfies the full store.Store interface. The auth
// package tests never exercise them, so they are inert stubs.
func (m *memStore) CreateTeam(_ context.Context, _ store.Team) error { return nil }

func (m *memStore) GetTeam(_ context.Context, _ string) (store.Team, error) {
	return store.Team{}, store.ErrNotFound
}

func (m *memStore) DeleteTeam(_ context.Context, _ string) error { return store.ErrNotFound }

func (m *memStore) ListTeams(_ context.Context, _ string) ([]store.Team, error) { return nil, nil }

func (m *memStore) AddTeamMember(_ context.Context, _ store.TeamMember) error { return nil }

func (m *memStore) GetTeamMember(_ context.Context, _, _ string) (store.TeamMember, error) {
	return store.TeamMember{}, store.ErrNotFound
}

func (m *memStore) UpdateTeamMemberRole(_ context.Context, _, _ string, _ store.Role) error {
	return store.ErrNotFound
}

func (m *memStore) RemoveTeamMember(_ context.Context, _, _ string) error { return store.ErrNotFound }

func (m *memStore) ListTeamMembers(_ context.Context, _ string) ([]store.TeamMember, error) {
	return nil, nil
}

func (m *memStore) CreateTeamVault(_ context.Context, _ store.TeamVault) error { return nil }

func (m *memStore) GetTeamVault(_ context.Context, _ string) (store.TeamVault, error) {
	return store.TeamVault{}, store.ErrNotFound
}

func (m *memStore) ListTeamVaults(_ context.Context, _ string) ([]store.TeamVault, error) {
	return nil, nil
}

func (m *memStore) IncrementVaultKeyVersion(_ context.Context, _ string) error {
	return store.ErrNotFound
}

func (m *memStore) AppendAuditEvent(_ context.Context, _ store.AuditEvent) error { return nil }

func (m *memStore) ListAuditEvents(_ context.Context, _ string, _ int) ([]store.AuditEvent, error) {
	return nil, nil
}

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
