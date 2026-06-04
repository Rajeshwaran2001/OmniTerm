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

func TestVaultItemUpsertAndGet(t *testing.T) {
	t.Parallel()
	ctx := context.Background()
	st := newTestStore(t)

	cases := []struct {
		name  string
		items []store.VaultItem
		want  []store.VaultItem // expected GetVaultItems result for "acct-1"
	}{
		{
			name: "single insert",
			items: []store.VaultItem{
				{ID: "i1", AccountID: "acct-1", Ciphertext: []byte("ct1"), UpdatedAt: 10},
			},
			want: []store.VaultItem{
				{ID: "i1", AccountID: "acct-1", Ciphertext: []byte("ct1"), UpdatedAt: 10},
			},
		},
		{
			name: "upsert same id updates not duplicates",
			items: []store.VaultItem{
				{ID: "i1", AccountID: "acct-1", Ciphertext: []byte("ct1"), UpdatedAt: 10},
				{ID: "i1", AccountID: "acct-1", Ciphertext: []byte("ct1-v2"), UpdatedAt: 20},
			},
			want: []store.VaultItem{
				{ID: "i1", AccountID: "acct-1", Ciphertext: []byte("ct1-v2"), UpdatedAt: 20},
			},
		},
		{
			name: "ordered newest first",
			items: []store.VaultItem{
				{ID: "old", AccountID: "acct-1", Ciphertext: []byte("a"), UpdatedAt: 5},
				{ID: "new", AccountID: "acct-1", Ciphertext: []byte("b"), UpdatedAt: 99},
			},
			want: []store.VaultItem{
				{ID: "new", AccountID: "acct-1", Ciphertext: []byte("b"), UpdatedAt: 99},
				{ID: "old", AccountID: "acct-1", Ciphertext: []byte("a"), UpdatedAt: 5},
			},
		},
	}

	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			fresh := newTestStore(t)
			for _, it := range c.items {
				if err := fresh.UpsertVaultItem(ctx, it); err != nil {
					t.Fatalf("UpsertVaultItem: %v", err)
				}
			}
			got, err := fresh.GetVaultItems(ctx, "acct-1")
			if err != nil {
				t.Fatalf("GetVaultItems: %v", err)
			}
			if len(got) != len(c.want) {
				t.Fatalf("len = %d, want %d (%+v)", len(got), len(c.want), got)
			}
			for i := range got {
				if got[i].ID != c.want[i].ID ||
					string(got[i].Ciphertext) != string(c.want[i].Ciphertext) ||
					got[i].UpdatedAt != c.want[i].UpdatedAt {
					t.Fatalf("item[%d] = %+v, want %+v", i, got[i], c.want[i])
				}
			}
		})
	}
	_ = st
}

func TestVaultItemScopedByAccount(t *testing.T) {
	t.Parallel()
	ctx := context.Background()
	st := newTestStore(t)

	if err := st.UpsertVaultItem(ctx, store.VaultItem{ID: "i1", AccountID: "acct-1", Ciphertext: []byte("a"), UpdatedAt: 1}); err != nil {
		t.Fatalf("upsert acct-1: %v", err)
	}
	if err := st.UpsertVaultItem(ctx, store.VaultItem{ID: "i2", AccountID: "acct-2", Ciphertext: []byte("b"), UpdatedAt: 1}); err != nil {
		t.Fatalf("upsert acct-2: %v", err)
	}

	got, err := st.GetVaultItems(ctx, "acct-1")
	if err != nil {
		t.Fatalf("GetVaultItems: %v", err)
	}
	if len(got) != 1 || got[0].ID != "i1" {
		t.Fatalf("acct-1 items = %+v, want only i1", got)
	}
}

func TestDeleteVaultItem(t *testing.T) {
	t.Parallel()
	ctx := context.Background()
	st := newTestStore(t)

	if err := st.UpsertVaultItem(ctx, store.VaultItem{ID: "i1", AccountID: "acct-1", Ciphertext: []byte("a"), UpdatedAt: 1}); err != nil {
		t.Fatalf("upsert: %v", err)
	}

	// Deleting under the wrong account must not remove the row and must report
	// not-found (authorization boundary).
	if err := st.DeleteVaultItem(ctx, "i1", "acct-2"); !errors.Is(err, store.ErrNotFound) {
		t.Fatalf("wrong-account delete err = %v, want ErrNotFound", err)
	}
	if got, _ := st.GetVaultItems(ctx, "acct-1"); len(got) != 1 {
		t.Fatalf("item removed by wrong account; got %+v", got)
	}

	// Correct account deletes successfully.
	if err := st.DeleteVaultItem(ctx, "i1", "acct-1"); err != nil {
		t.Fatalf("delete: %v", err)
	}
	if got, _ := st.GetVaultItems(ctx, "acct-1"); len(got) != 0 {
		t.Fatalf("item not deleted; got %+v", got)
	}

	// Deleting a non-existent item reports not-found.
	if err := st.DeleteVaultItem(ctx, "ghost", "acct-1"); !errors.Is(err, store.ErrNotFound) {
		t.Fatalf("missing delete err = %v, want ErrNotFound", err)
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
