// Package postgres will provide a Postgres-backed implementation of
// store.Store for production deployments. It is stubbed for now: Open errors
// loudly so a misconfigured deployment fails fast rather than silently using
// an empty store.
package postgres

import (
	"context"
	"errors"

	"github.com/omniterm/server/internal/store"
)

// ErrNotImplemented is returned by Open until the Postgres backend is wired.
var ErrNotImplemented = errors.New("postgres store: not yet implemented")

// PostgresStore is the (not-yet-implemented) Postgres store.Store.
type PostgresStore struct{}

// compile-time assertion that PostgresStore satisfies the interface.
var _ store.Store = (*PostgresStore)(nil)

// Open returns ErrNotImplemented. The Postgres backend is planned but not yet
// wired; callers must not treat a nil error as success.
func Open(dsn string) (*PostgresStore, error) {
	return nil, ErrNotImplemented
}

// CreateAccount is not implemented.
func (s *PostgresStore) CreateAccount(ctx context.Context, a store.Account) error {
	return ErrNotImplemented
}

// GetAccountByEmail is not implemented.
func (s *PostgresStore) GetAccountByEmail(ctx context.Context, email string) (store.Account, error) {
	return store.Account{}, ErrNotImplemented
}

// CreateSession is not implemented.
func (s *PostgresStore) CreateSession(ctx context.Context, sess store.Session) error {
	return ErrNotImplemented
}

// GetSession is not implemented.
func (s *PostgresStore) GetSession(ctx context.Context, token string) (store.Session, error) {
	return store.Session{}, ErrNotImplemented
}

// DeleteSession is not implemented.
func (s *PostgresStore) DeleteSession(ctx context.Context, token string) error {
	return ErrNotImplemented
}

// UpsertVaultItem is not implemented.
func (s *PostgresStore) UpsertVaultItem(ctx context.Context, item store.VaultItem) error {
	return ErrNotImplemented
}

// GetVaultItems is not implemented.
func (s *PostgresStore) GetVaultItems(ctx context.Context, accountID string) ([]store.VaultItem, error) {
	return nil, ErrNotImplemented
}

// DeleteVaultItem is not implemented.
func (s *PostgresStore) DeleteVaultItem(ctx context.Context, id, accountID string) error {
	return ErrNotImplemented
}

// Close is not implemented.
func (s *PostgresStore) Close() error {
	return ErrNotImplemented
}
