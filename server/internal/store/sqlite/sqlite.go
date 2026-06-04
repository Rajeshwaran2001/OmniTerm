// Package sqlite provides a SQLite-backed implementation of store.Store,
// intended for small self-host installations. It uses database/sql with the
// mattn/go-sqlite3 driver (CGo).
package sqlite

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"strings"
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
    public_key BLOB,
    created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
    token TEXT PRIMARY KEY,
    account_id TEXT NOT NULL REFERENCES accounts(id),
    expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires_at);
CREATE TABLE IF NOT EXISTS vault_items (
    id          TEXT NOT NULL,
    account_id  TEXT NOT NULL REFERENCES accounts(id),
    ciphertext  BLOB NOT NULL,
    updated_at  INTEGER NOT NULL,
    PRIMARY KEY (id, account_id)
);
CREATE INDEX IF NOT EXISTS idx_vault_items_account ON vault_items(account_id);
CREATE TABLE IF NOT EXISTS teams (
    id         TEXT PRIMARY KEY,
    name       TEXT NOT NULL,
    owner_id   TEXT NOT NULL REFERENCES accounts(id),
    created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS team_members (
    team_id     TEXT NOT NULL REFERENCES teams(id),
    account_id  TEXT NOT NULL REFERENCES accounts(id),
    role        TEXT NOT NULL CHECK(role IN ('owner','admin','member','read-only')),
    wrapped_key BLOB,
    public_key  BLOB,
    joined_at   INTEGER NOT NULL,
    PRIMARY KEY (team_id, account_id)
);
CREATE TABLE IF NOT EXISTS team_vaults (
    id                   TEXT PRIMARY KEY,
    team_id              TEXT NOT NULL REFERENCES teams(id),
    name                 TEXT NOT NULL,
    content_key_version  INTEGER NOT NULL DEFAULT 1,
    created_at           INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS audit_events (
    id           TEXT PRIMARY KEY,
    team_id      TEXT,
    account_id   TEXT NOT NULL,
    action       TEXT NOT NULL,
    resource_id  TEXT,
    occurred_at  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_audit_team ON audit_events(team_id, occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_team_members_account ON team_members(account_id);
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
	// Append the foreign_keys pragma to the DSN so it is enabled on every
	// connection in the pool. SQLite ignores REFERENCES clauses by default;
	// without this, team_members.account_id is never validated against accounts.
	dsn := path + "?_foreign_keys=on"
	db, err := sql.Open("sqlite3", dsn)
	if err != nil {
		return nil, fmt.Errorf("sqlite open: %w", err)
	}
	// SQLite allows only one writer; cap the pool to avoid "database is locked".
	db.SetMaxOpenConns(1)
	if _, err := db.Exec(schema); err != nil {
		_ = db.Close()
		return nil, fmt.Errorf("sqlite migrate: %w", err)
	}
	if err := migrateAccountPublicKey(db); err != nil {
		_ = db.Close()
		return nil, fmt.Errorf("sqlite migrate public_key: %w", err)
	}
	return &SQLiteStore{db: db}, nil
}

// migrateAccountPublicKey adds the accounts.public_key column on databases that
// were created before it existed. SQLite has no "ADD COLUMN IF NOT EXISTS", so a
// duplicate-column error is treated as already-applied and swallowed.
func migrateAccountPublicKey(db *sql.DB) error {
	_, err := db.Exec(`ALTER TABLE accounts ADD COLUMN public_key BLOB`)
	if err != nil && !strings.Contains(err.Error(), "duplicate column name") {
		return err
	}
	return nil
}

// CreateAccount inserts a new account row.
func (s *SQLiteStore) CreateAccount(ctx context.Context, a store.Account) error {
	_, err := s.db.ExecContext(ctx,
		`INSERT INTO accounts (id, email, auth_key_hash, auth_key_salt, public_key, created_at)
		 VALUES (?, ?, ?, ?, ?, ?)`,
		a.ID, a.Email, a.AuthKeyHash, a.AuthKeySalt, a.PublicKey, a.CreatedAt,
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
		`SELECT id, email, auth_key_hash, auth_key_salt, public_key, created_at
		 FROM accounts WHERE email = ?`, email,
	).Scan(&a.ID, &a.Email, &a.AuthKeyHash, &a.AuthKeySalt, &a.PublicKey, &a.CreatedAt)
	if errors.Is(err, sql.ErrNoRows) {
		return store.Account{}, store.ErrNotFound
	}
	if err != nil {
		return store.Account{}, fmt.Errorf("sqlite get account: %w", err)
	}
	return a, nil
}

// GetAccountByID returns the account for the given ID, or store.ErrNotFound.
func (s *SQLiteStore) GetAccountByID(ctx context.Context, id string) (store.Account, error) {
	var a store.Account
	err := s.db.QueryRowContext(ctx,
		`SELECT id, email, auth_key_hash, auth_key_salt, public_key, created_at
		 FROM accounts WHERE id = ?`, id,
	).Scan(&a.ID, &a.Email, &a.AuthKeyHash, &a.AuthKeySalt, &a.PublicKey, &a.CreatedAt)
	if errors.Is(err, sql.ErrNoRows) {
		return store.Account{}, store.ErrNotFound
	}
	if err != nil {
		return store.Account{}, fmt.Errorf("sqlite get account by id: %w", err)
	}
	return a, nil
}

// SetAccountPublicKey stores the caller's X25519 public key. Returns
// store.ErrNotFound when no account matches accountID.
func (s *SQLiteStore) SetAccountPublicKey(ctx context.Context, accountID string, pubKey []byte) error {
	res, err := s.db.ExecContext(ctx,
		`UPDATE accounts SET public_key = ? WHERE id = ?`, pubKey, accountID,
	)
	if err != nil {
		return fmt.Errorf("sqlite set account public key: %w", err)
	}
	n, err := res.RowsAffected()
	if err != nil {
		return fmt.Errorf("sqlite set account public key rows affected: %w", err)
	}
	if n == 0 {
		return store.ErrNotFound
	}
	return nil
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

// UpsertVaultItem inserts a vault item or replaces the existing row with the
// same (id, account_id) primary key. Last write wins.
func (s *SQLiteStore) UpsertVaultItem(ctx context.Context, item store.VaultItem) error {
	_, err := s.db.ExecContext(ctx,
		`INSERT OR REPLACE INTO vault_items (id, account_id, ciphertext, updated_at)
		 VALUES (?, ?, ?, ?)`,
		item.ID, item.AccountID, item.Ciphertext, item.UpdatedAt,
	)
	if err != nil {
		return fmt.Errorf("sqlite upsert vault item: %w", err)
	}
	return nil
}

// GetVaultItems returns all vault items for accountID, newest first.
func (s *SQLiteStore) GetVaultItems(ctx context.Context, accountID string) ([]store.VaultItem, error) {
	rows, err := s.db.QueryContext(ctx,
		`SELECT id, account_id, ciphertext, updated_at
		 FROM vault_items WHERE account_id = ? ORDER BY updated_at DESC`, accountID,
	)
	if err != nil {
		return nil, fmt.Errorf("sqlite get vault items: %w", err)
	}
	defer func() { _ = rows.Close() }()

	var items []store.VaultItem
	for rows.Next() {
		var item store.VaultItem
		if err := rows.Scan(&item.ID, &item.AccountID, &item.Ciphertext, &item.UpdatedAt); err != nil {
			return nil, fmt.Errorf("sqlite scan vault item: %w", err)
		}
		items = append(items, item)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("sqlite iterate vault items: %w", err)
	}
	return items, nil
}

// DeleteVaultItem removes the vault item with the given id, scoped to
// accountID. The account_id match is an authorization check: it prevents one
// account from deleting another's item. Returns store.ErrNotFound if no row
// matched.
func (s *SQLiteStore) DeleteVaultItem(ctx context.Context, id, accountID string) error {
	res, err := s.db.ExecContext(ctx,
		`DELETE FROM vault_items WHERE id = ? AND account_id = ?`, id, accountID,
	)
	if err != nil {
		return fmt.Errorf("sqlite delete vault item: %w", err)
	}
	n, err := res.RowsAffected()
	if err != nil {
		return fmt.Errorf("sqlite delete vault item rows affected: %w", err)
	}
	if n == 0 {
		return store.ErrNotFound
	}
	return nil
}

// CreateTeam inserts a new team row.
func (s *SQLiteStore) CreateTeam(ctx context.Context, t store.Team) error {
	_, err := s.db.ExecContext(ctx,
		`INSERT INTO teams (id, name, owner_id, created_at) VALUES (?, ?, ?, ?)`,
		t.ID, t.Name, t.OwnerID, t.CreatedAt,
	)
	if err != nil {
		return fmt.Errorf("sqlite create team: %w", err)
	}
	return nil
}

// GetTeam returns the team by ID, or store.ErrNotFound.
func (s *SQLiteStore) GetTeam(ctx context.Context, teamID string) (store.Team, error) {
	var t store.Team
	err := s.db.QueryRowContext(ctx,
		`SELECT id, name, owner_id, created_at FROM teams WHERE id = ?`, teamID,
	).Scan(&t.ID, &t.Name, &t.OwnerID, &t.CreatedAt)
	if errors.Is(err, sql.ErrNoRows) {
		return store.Team{}, store.ErrNotFound
	}
	if err != nil {
		return store.Team{}, fmt.Errorf("sqlite get team: %w", err)
	}
	return t, nil
}

// DeleteTeam removes a team and all of its members and vaults. The deletes run
// sequentially in a single transaction (no SQL cascade is declared).
func (s *SQLiteStore) DeleteTeam(ctx context.Context, teamID string) error {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return fmt.Errorf("sqlite delete team begin: %w", err)
	}
	defer func() { _ = tx.Rollback() }()

	if _, err := tx.ExecContext(ctx, `DELETE FROM team_vaults WHERE team_id = ?`, teamID); err != nil {
		return fmt.Errorf("sqlite delete team vaults: %w", err)
	}
	if _, err := tx.ExecContext(ctx, `DELETE FROM team_members WHERE team_id = ?`, teamID); err != nil {
		return fmt.Errorf("sqlite delete team members: %w", err)
	}
	res, err := tx.ExecContext(ctx, `DELETE FROM teams WHERE id = ?`, teamID)
	if err != nil {
		return fmt.Errorf("sqlite delete team: %w", err)
	}
	n, err := res.RowsAffected()
	if err != nil {
		return fmt.Errorf("sqlite delete team rows affected: %w", err)
	}
	if n == 0 {
		return store.ErrNotFound
	}
	if err := tx.Commit(); err != nil {
		return fmt.Errorf("sqlite delete team commit: %w", err)
	}
	return nil
}

// ListTeams returns every team the account is a member of, newest first.
func (s *SQLiteStore) ListTeams(ctx context.Context, accountID string) ([]store.Team, error) {
	rows, err := s.db.QueryContext(ctx,
		`SELECT t.id, t.name, t.owner_id, t.created_at
		 FROM teams t
		 JOIN team_members m ON m.team_id = t.id
		 WHERE m.account_id = ?
		 ORDER BY t.created_at DESC`, accountID,
	)
	if err != nil {
		return nil, fmt.Errorf("sqlite list teams: %w", err)
	}
	defer func() { _ = rows.Close() }()

	var teams []store.Team
	for rows.Next() {
		var t store.Team
		if err := rows.Scan(&t.ID, &t.Name, &t.OwnerID, &t.CreatedAt); err != nil {
			return nil, fmt.Errorf("sqlite scan team: %w", err)
		}
		teams = append(teams, t)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("sqlite iterate teams: %w", err)
	}
	return teams, nil
}

// AddTeamMember inserts or updates a team membership row. Upsert semantics are
// required so that re-wrapping the content key after member revocation (which
// removes then re-adds the remaining members with a fresh wrapped_key) succeeds
// without a UNIQUE constraint error.
func (s *SQLiteStore) AddTeamMember(ctx context.Context, m store.TeamMember) error {
	_, err := s.db.ExecContext(ctx,
		`INSERT INTO team_members (team_id, account_id, role, wrapped_key, public_key, joined_at)
		 VALUES (?, ?, ?, ?, ?, ?)
		 ON CONFLICT(team_id, account_id) DO UPDATE SET
		   role        = excluded.role,
		   wrapped_key = excluded.wrapped_key,
		   public_key  = excluded.public_key`,
		m.TeamID, m.AccountID, string(m.Role), m.WrappedKey, m.PublicKey, m.JoinedAt,
	)
	if err != nil {
		return fmt.Errorf("sqlite add team member: %w", err)
	}
	return nil
}

// GetTeamMember returns the membership for (teamID, accountID), or
// store.ErrNotFound when the pair does not exist.
func (s *SQLiteStore) GetTeamMember(ctx context.Context, teamID, accountID string) (store.TeamMember, error) {
	var m store.TeamMember
	var role string
	err := s.db.QueryRowContext(ctx,
		`SELECT team_id, account_id, role, wrapped_key, public_key, joined_at
		 FROM team_members WHERE team_id = ? AND account_id = ?`, teamID, accountID,
	).Scan(&m.TeamID, &m.AccountID, &role, &m.WrappedKey, &m.PublicKey, &m.JoinedAt)
	if errors.Is(err, sql.ErrNoRows) {
		return store.TeamMember{}, store.ErrNotFound
	}
	if err != nil {
		return store.TeamMember{}, fmt.Errorf("sqlite get team member: %w", err)
	}
	m.Role = store.Role(role)
	return m, nil
}

// UpdateTeamMemberRole sets a new role for an existing member. Returns
// store.ErrNotFound when the pair does not exist.
func (s *SQLiteStore) UpdateTeamMemberRole(ctx context.Context, teamID, accountID string, role store.Role) error {
	res, err := s.db.ExecContext(ctx,
		`UPDATE team_members SET role = ? WHERE team_id = ? AND account_id = ?`,
		string(role), teamID, accountID,
	)
	if err != nil {
		return fmt.Errorf("sqlite update team member role: %w", err)
	}
	n, err := res.RowsAffected()
	if err != nil {
		return fmt.Errorf("sqlite update team member role rows affected: %w", err)
	}
	if n == 0 {
		return store.ErrNotFound
	}
	return nil
}

// RemoveTeamMember deletes a membership row. Returns store.ErrNotFound when the
// pair does not exist.
func (s *SQLiteStore) RemoveTeamMember(ctx context.Context, teamID, accountID string) error {
	res, err := s.db.ExecContext(ctx,
		`DELETE FROM team_members WHERE team_id = ? AND account_id = ?`, teamID, accountID,
	)
	if err != nil {
		return fmt.Errorf("sqlite remove team member: %w", err)
	}
	n, err := res.RowsAffected()
	if err != nil {
		return fmt.Errorf("sqlite remove team member rows affected: %w", err)
	}
	if n == 0 {
		return store.ErrNotFound
	}
	return nil
}

// ListTeamMembers returns all members of a team, oldest membership first.
func (s *SQLiteStore) ListTeamMembers(ctx context.Context, teamID string) ([]store.TeamMember, error) {
	rows, err := s.db.QueryContext(ctx,
		`SELECT team_id, account_id, role, wrapped_key, public_key, joined_at
		 FROM team_members WHERE team_id = ? ORDER BY joined_at ASC`, teamID,
	)
	if err != nil {
		return nil, fmt.Errorf("sqlite list team members: %w", err)
	}
	defer func() { _ = rows.Close() }()

	var members []store.TeamMember
	for rows.Next() {
		var m store.TeamMember
		var role string
		if err := rows.Scan(&m.TeamID, &m.AccountID, &role, &m.WrappedKey, &m.PublicKey, &m.JoinedAt); err != nil {
			return nil, fmt.Errorf("sqlite scan team member: %w", err)
		}
		m.Role = store.Role(role)
		members = append(members, m)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("sqlite iterate team members: %w", err)
	}
	return members, nil
}

// CreateTeamVault inserts a new team vault row.
func (s *SQLiteStore) CreateTeamVault(ctx context.Context, v store.TeamVault) error {
	version := v.ContentKeyVersion
	if version == 0 {
		version = 1
	}
	_, err := s.db.ExecContext(ctx,
		`INSERT INTO team_vaults (id, team_id, name, content_key_version, created_at)
		 VALUES (?, ?, ?, ?, ?)`,
		v.ID, v.TeamID, v.Name, version, v.CreatedAt,
	)
	if err != nil {
		return fmt.Errorf("sqlite create team vault: %w", err)
	}
	return nil
}

// GetTeamVault returns the team vault by ID, or store.ErrNotFound.
func (s *SQLiteStore) GetTeamVault(ctx context.Context, vaultID string) (store.TeamVault, error) {
	var v store.TeamVault
	err := s.db.QueryRowContext(ctx,
		`SELECT id, team_id, name, content_key_version, created_at
		 FROM team_vaults WHERE id = ?`, vaultID,
	).Scan(&v.ID, &v.TeamID, &v.Name, &v.ContentKeyVersion, &v.CreatedAt)
	if errors.Is(err, sql.ErrNoRows) {
		return store.TeamVault{}, store.ErrNotFound
	}
	if err != nil {
		return store.TeamVault{}, fmt.Errorf("sqlite get team vault: %w", err)
	}
	return v, nil
}

// ListTeamVaults returns all vaults belonging to a team, newest first.
func (s *SQLiteStore) ListTeamVaults(ctx context.Context, teamID string) ([]store.TeamVault, error) {
	rows, err := s.db.QueryContext(ctx,
		`SELECT id, team_id, name, content_key_version, created_at
		 FROM team_vaults WHERE team_id = ? ORDER BY created_at DESC`, teamID,
	)
	if err != nil {
		return nil, fmt.Errorf("sqlite list team vaults: %w", err)
	}
	defer func() { _ = rows.Close() }()

	var vaults []store.TeamVault
	for rows.Next() {
		var v store.TeamVault
		if err := rows.Scan(&v.ID, &v.TeamID, &v.Name, &v.ContentKeyVersion, &v.CreatedAt); err != nil {
			return nil, fmt.Errorf("sqlite scan team vault: %w", err)
		}
		vaults = append(vaults, v)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("sqlite iterate team vaults: %w", err)
	}
	return vaults, nil
}

// IncrementVaultKeyVersion bumps a vault's content_key_version by one. Returns
// store.ErrNotFound when the vault does not exist.
func (s *SQLiteStore) IncrementVaultKeyVersion(ctx context.Context, vaultID string) error {
	res, err := s.db.ExecContext(ctx,
		`UPDATE team_vaults SET content_key_version = content_key_version + 1 WHERE id = ?`, vaultID,
	)
	if err != nil {
		return fmt.Errorf("sqlite increment vault key version: %w", err)
	}
	n, err := res.RowsAffected()
	if err != nil {
		return fmt.Errorf("sqlite increment vault key version rows affected: %w", err)
	}
	if n == 0 {
		return store.ErrNotFound
	}
	return nil
}

// AppendAuditEvent inserts a metadata-only audit record.
func (s *SQLiteStore) AppendAuditEvent(ctx context.Context, e store.AuditEvent) error {
	_, err := s.db.ExecContext(ctx,
		`INSERT INTO audit_events (id, team_id, account_id, action, resource_id, occurred_at)
		 VALUES (?, ?, ?, ?, ?, ?)`,
		e.ID, nullableString(e.TeamID), e.AccountID, e.Action, nullableString(e.ResourceID), e.OccurredAt,
	)
	if err != nil {
		return fmt.Errorf("sqlite append audit event: %w", err)
	}
	return nil
}

// ListAuditEvents returns a team's audit events, newest first. A non-positive
// limit defaults to 100.
func (s *SQLiteStore) ListAuditEvents(ctx context.Context, teamID string, limit int) ([]store.AuditEvent, error) {
	if limit <= 0 {
		limit = 100
	}
	rows, err := s.db.QueryContext(ctx,
		`SELECT id, team_id, account_id, action, resource_id, occurred_at
		 FROM audit_events WHERE team_id = ? ORDER BY occurred_at DESC LIMIT ?`, teamID, limit,
	)
	if err != nil {
		return nil, fmt.Errorf("sqlite list audit events: %w", err)
	}
	defer func() { _ = rows.Close() }()

	var events []store.AuditEvent
	for rows.Next() {
		var e store.AuditEvent
		var teamIDVal, resourceIDVal sql.NullString
		if err := rows.Scan(&e.ID, &teamIDVal, &e.AccountID, &e.Action, &resourceIDVal, &e.OccurredAt); err != nil {
			return nil, fmt.Errorf("sqlite scan audit event: %w", err)
		}
		e.TeamID = teamIDVal.String
		e.ResourceID = resourceIDVal.String
		events = append(events, e)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("sqlite iterate audit events: %w", err)
	}
	return events, nil
}

// nullableString maps an empty string to a NULL column value so that
// account-level audit events (no team) leave team_id NULL rather than "".
func nullableString(s string) any {
	if s == "" {
		return nil
	}
	return s
}

// Close closes the underlying database handle.
func (s *SQLiteStore) Close() error {
	if err := s.db.Close(); err != nil {
		return fmt.Errorf("sqlite close: %w", err)
	}
	return nil
}
