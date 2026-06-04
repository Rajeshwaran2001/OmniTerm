// Package store defines the persistence interface for the OmniTerm sync server
// and the data types it operates on. The server is zero-knowledge: nothing here
// holds an encryption key or plaintext vault data. Accounts persist only a
// server-side hash of the client-derived auth key (see README for the split).
package store

import (
	"context"
	"errors"
)

// ErrNotFound is returned by lookups when no matching row exists (or, for
// sessions, when the token has expired).
var ErrNotFound = errors.New("store: not found")

// Account holds the persisted account record. AuthKeyHash is a server-side
// hash of the client-derived auth key — never the encryption key, never the
// password.
type Account struct {
	ID          string
	Email       string
	AuthKeyHash []byte // Argon2id hash of the auth key (NOT the encryption key)
	AuthKeySalt []byte // salt used to hash the auth key server-side
	CreatedAt   int64  // unix seconds
}

// Session holds an active session token.
type Session struct {
	Token     string
	AccountID string
	ExpiresAt int64 // unix seconds
}

// VaultItem is an opaque encrypted blob identified by a client-assigned UUID.
// The server never decrypts it; Ciphertext is base64-encoded client-side
// AES-256-GCM ciphertext that only the account holder can decrypt.
type VaultItem struct {
	ID         string // client-assigned UUID; stable across updates
	AccountID  string
	Ciphertext []byte // raw bytes; stored as BLOB
	UpdatedAt  int64  // unix seconds; last-write-wins conflict resolution
}

// Store is the persistence interface. Both Postgres and SQLite implement it.
type Store interface {
	// Accounts
	CreateAccount(ctx context.Context, a Account) error
	GetAccountByEmail(ctx context.Context, email string) (Account, error)

	// Sessions
	CreateSession(ctx context.Context, s Session) error
	GetSession(ctx context.Context, token string) (Session, error)
	DeleteSession(ctx context.Context, token string) error

	// VaultItems
	UpsertVaultItem(ctx context.Context, item VaultItem) error
	GetVaultItems(ctx context.Context, accountID string) ([]VaultItem, error)
	DeleteVaultItem(ctx context.Context, id, accountID string) error

	// Housekeeping
	Close() error
}
