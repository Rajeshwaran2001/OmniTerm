package sqlite

import (
	"context"
	"errors"
	"path/filepath"
	"testing"
	"time"

	"github.com/omniterm/server/internal/store"
)

func newTestStore(t *testing.T) *SQLiteStore {
	t.Helper()
	path := filepath.Join(t.TempDir(), "test.db")
	st, err := Open(path)
	if err != nil {
		t.Fatalf("Open: %v", err)
	}
	t.Cleanup(func() {
		if err := st.Close(); err != nil {
			t.Errorf("Close: %v", err)
		}
	})
	return st
}

func TestAccountRoundTrip(t *testing.T) {
	t.Parallel()
	ctx := context.Background()
	st := newTestStore(t)

	want := store.Account{
		ID:          "acct-1",
		Email:       "a@example.com",
		AuthKeyHash: []byte{1, 2, 3},
		AuthKeySalt: []byte{4, 5, 6},
		CreatedAt:   time.Now().Unix(),
	}
	if err := st.CreateAccount(ctx, want); err != nil {
		t.Fatalf("CreateAccount: %v", err)
	}

	got, err := st.GetAccountByEmail(ctx, "a@example.com")
	if err != nil {
		t.Fatalf("GetAccountByEmail: %v", err)
	}
	if got.ID != want.ID || got.Email != want.Email ||
		string(got.AuthKeyHash) != string(want.AuthKeyHash) ||
		string(got.AuthKeySalt) != string(want.AuthKeySalt) ||
		got.CreatedAt != want.CreatedAt {
		t.Fatalf("round-trip mismatch: got %+v want %+v", got, want)
	}
}

func TestGetAccountNotFound(t *testing.T) {
	t.Parallel()
	st := newTestStore(t)
	if _, err := st.GetAccountByEmail(context.Background(), "ghost@example.com"); !errors.Is(err, store.ErrNotFound) {
		t.Fatalf("err = %v, want ErrNotFound", err)
	}
}

func TestDuplicateEmailFails(t *testing.T) {
	t.Parallel()
	ctx := context.Background()
	st := newTestStore(t)

	a := store.Account{ID: "1", Email: "dup@example.com", AuthKeyHash: []byte{1}, AuthKeySalt: []byte{2}, CreatedAt: 1}
	if err := st.CreateAccount(ctx, a); err != nil {
		t.Fatalf("first CreateAccount: %v", err)
	}
	a.ID = "2"
	if err := st.CreateAccount(ctx, a); err == nil {
		t.Fatal("expected duplicate-email error, got nil")
	}
}

func TestSessionLifecycle(t *testing.T) {
	t.Parallel()
	ctx := context.Background()
	st := newTestStore(t)

	sess := store.Session{Token: "tok-1", AccountID: "acct-1", ExpiresAt: time.Now().Add(time.Hour).Unix()}
	if err := st.CreateSession(ctx, sess); err != nil {
		t.Fatalf("CreateSession: %v", err)
	}

	got, err := st.GetSession(ctx, "tok-1")
	if err != nil {
		t.Fatalf("GetSession: %v", err)
	}
	if got.AccountID != "acct-1" {
		t.Fatalf("AccountID = %q, want acct-1", got.AccountID)
	}

	if err := st.DeleteSession(ctx, "tok-1"); err != nil {
		t.Fatalf("DeleteSession: %v", err)
	}
	if _, err := st.GetSession(ctx, "tok-1"); !errors.Is(err, store.ErrNotFound) {
		t.Fatalf("after delete: err = %v, want ErrNotFound", err)
	}
}

func TestExpiredSessionNotReturned(t *testing.T) {
	t.Parallel()
	ctx := context.Background()
	st := newTestStore(t)

	expired := store.Session{Token: "old", AccountID: "acct-1", ExpiresAt: time.Now().Add(-time.Hour).Unix()}
	if err := st.CreateSession(ctx, expired); err != nil {
		t.Fatalf("CreateSession: %v", err)
	}
	if _, err := st.GetSession(ctx, "old"); !errors.Is(err, store.ErrNotFound) {
		t.Fatalf("expired session: err = %v, want ErrNotFound", err)
	}
}
