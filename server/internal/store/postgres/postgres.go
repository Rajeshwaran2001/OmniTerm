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

// GetAccountByID is not implemented.
func (s *PostgresStore) GetAccountByID(ctx context.Context, id string) (store.Account, error) {
	return store.Account{}, ErrNotImplemented
}

// SetAccountPublicKey is not implemented.
func (s *PostgresStore) SetAccountPublicKey(ctx context.Context, accountID string, pubKey []byte) error {
	return ErrNotImplemented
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

// CreateTeam is not implemented.
func (s *PostgresStore) CreateTeam(ctx context.Context, t store.Team) error {
	return ErrNotImplemented
}

// GetTeam is not implemented.
func (s *PostgresStore) GetTeam(ctx context.Context, teamID string) (store.Team, error) {
	return store.Team{}, ErrNotImplemented
}

// DeleteTeam is not implemented.
func (s *PostgresStore) DeleteTeam(ctx context.Context, teamID string) error {
	return ErrNotImplemented
}

// ListTeams is not implemented.
func (s *PostgresStore) ListTeams(ctx context.Context, accountID string) ([]store.Team, error) {
	return nil, ErrNotImplemented
}

// AddTeamMember is not implemented.
func (s *PostgresStore) AddTeamMember(ctx context.Context, m store.TeamMember) error {
	return ErrNotImplemented
}

// GetTeamMember is not implemented.
func (s *PostgresStore) GetTeamMember(ctx context.Context, teamID, accountID string) (store.TeamMember, error) {
	return store.TeamMember{}, ErrNotImplemented
}

// UpdateTeamMemberRole is not implemented.
func (s *PostgresStore) UpdateTeamMemberRole(ctx context.Context, teamID, accountID string, role store.Role) error {
	return ErrNotImplemented
}

// RemoveTeamMember is not implemented.
func (s *PostgresStore) RemoveTeamMember(ctx context.Context, teamID, accountID string) error {
	return ErrNotImplemented
}

// ListTeamMembers is not implemented.
func (s *PostgresStore) ListTeamMembers(ctx context.Context, teamID string) ([]store.TeamMember, error) {
	return nil, ErrNotImplemented
}

// CreateTeamVault is not implemented.
func (s *PostgresStore) CreateTeamVault(ctx context.Context, v store.TeamVault) error {
	return ErrNotImplemented
}

// GetTeamVault is not implemented.
func (s *PostgresStore) GetTeamVault(ctx context.Context, vaultID string) (store.TeamVault, error) {
	return store.TeamVault{}, ErrNotImplemented
}

// ListTeamVaults is not implemented.
func (s *PostgresStore) ListTeamVaults(ctx context.Context, teamID string) ([]store.TeamVault, error) {
	return nil, ErrNotImplemented
}

// IncrementVaultKeyVersion is not implemented.
func (s *PostgresStore) IncrementVaultKeyVersion(ctx context.Context, vaultID string) error {
	return ErrNotImplemented
}

// AppendAuditEvent is not implemented.
func (s *PostgresStore) AppendAuditEvent(ctx context.Context, e store.AuditEvent) error {
	return ErrNotImplemented
}

// ListAuditEvents is not implemented.
func (s *PostgresStore) ListAuditEvents(ctx context.Context, teamID string, limit int) ([]store.AuditEvent, error) {
	return nil, ErrNotImplemented
}

// Close is not implemented.
func (s *PostgresStore) Close() error {
	return ErrNotImplemented
}
