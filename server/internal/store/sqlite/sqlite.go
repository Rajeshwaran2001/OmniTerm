// Package sqlite provides a SQLite-backed implementation of store.Store,
// intended for small self-host installations. It uses database/sql with the
// mattn/go-sqlite3 driver (CGo).
package sqlite

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"time"

	_ "github.com/mattn/go-sqlite3"

	"github.com/omniterm/server/internal/store"
)

const schema = `
CREATE TABLE IF NOT EXISTS accounts (
    id TEXT PRIMARY KEY,
    email TEXT UNIQUE NOT NULL,
    auth_key_hash BLOB NOT NULL,
    auth_key_salt BLOB NOT NULL,
    created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
    token TEXT PRIMARY KEY,
    account_id TEXT NOT NULL REFERENCES accounts(id),
    expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires_at);
`

// SQLiteStore is a store.Store backed by a SQLite database file.
type SQLiteStore struct {
	db *sql.DB
}

// compile-time assertion that SQLiteStore satisfies the interface.
var _ store.Store = (*SQLiteStore)(nil)

// Open opens (creating if necessary) the SQLite database at path and runs the
// schema migration. The returned store must be closed by the caller.
func Open(path string) (*SQLiteStore, error) {
	db, err := sql.Open("sqlite3", path)
	if err != nil {
		return nil, fmt.Errorf("sqlite open: %w", err)
	}
	// SQLite allows only one writer; cap the pool to avoid "database is locked".
	db.SetMaxOpenConns(1)
	if _, err := db.Exec(schema); err != nil {
		_ = db.Close()
		return nil, fmt.Errorf("sqlite migrate: %w", err)
	}
	return &SQLiteStore{db: db}, nil
}

// CreateAccount inserts a new account row.
func (s *SQLiteStore) CreateAccount(ctx context.Context, a store.Account) error {
	_, err := s.db.ExecContext(ctx,
		`INSERT INTO accounts (id, email, auth_key_hash, auth_key_salt, created_at)
		 VALUES (?, ?, ?, ?, ?)`,
		a.ID, a.Email, a.AuthKeyHash, a.AuthKeySalt, a.CreatedAt,
	)
	if err != nil {
		return fmt.Errorf("sqlite create account: %w", err)
	}
	return nil
}

// GetAccountByEmail returns the account for email, or store.ErrNotFound.
func (s *SQLiteStore) GetAccountByEmail(ctx context.Context, email string) (store.Account, error) {
	var a store.Account
	err := s.db.QueryRowContext(ctx,
		`SELECT id, email, auth_key_hash, auth_key_salt, created_at
		 FROM accounts WHERE email = ?`, email,
	).Scan(&a.ID, &a.Email, &a.AuthKeyHash, &a.AuthKeySalt, &a.CreatedAt)
	if errors.Is(err, sql.ErrNoRows) {
		return store.Account{}, store.ErrNotFound
	}
	if err != nil {
		return store.Account{}, fmt.Errorf("sqlite get account: %w", err)
	}
	return a, nil
}

// CreateSession inserts a new session row.
func (s *SQLiteStore) CreateSession(ctx context.Context, sess store.Session) error {
	_, err := s.db.ExecContext(ctx,
		`INSERT INTO sessions (token, account_id, expires_at) VALUES (?, ?, ?)`,
		sess.Token, sess.AccountID, sess.ExpiresAt,
	)
	if err != nil {
		return fmt.Errorf("sqlite create session: %w", err)
	}
	return nil
}

// GetSession returns a non-expired session by token, or store.ErrNotFound.
func (s *SQLiteStore) GetSession(ctx context.Context, token string) (store.Session, error) {
	var sess store.Session
	now := time.Now().Unix()
	err := s.db.QueryRowContext(ctx,
		`SELECT token, account_id, expires_at
		 FROM sessions WHERE token = ? AND expires_at > ?`, token, now,
	).Scan(&sess.Token, &sess.AccountID, &sess.ExpiresAt)
	if errors.Is(err, sql.ErrNoRows) {
		return store.Session{}, store.ErrNotFound
	}
	if err != nil {
		return store.Session{}, fmt.Errorf("sqlite get session: %w", err)
	}
	return sess, nil
}

// DeleteSession removes a session token (idempotent).
func (s *SQLiteStore) DeleteSession(ctx context.Context, token string) error {
	if _, err := s.db.ExecContext(ctx, `DELETE FROM sessions WHERE token = ?`, token); err != nil {
		return fmt.Errorf("sqlite delete session: %w", err)
	}
	return nil
}

// Close closes the underlying database handle.
func (s *SQLiteStore) Close() error {
	if err := s.db.Close(); err != nil {
		return fmt.Errorf("sqlite close: %w", err)
	}
	return nil
}
