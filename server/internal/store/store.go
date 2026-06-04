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

// ErrForbidden is returned when an action is not permitted by the caller's role.
var ErrForbidden = errors.New("store: forbidden")

// Account holds the persisted account record. AuthKeyHash is a server-side
// hash of the client-derived auth key — never the encryption key, never the
// password.
type Account struct {
	ID          string
	Email       string
	AuthKeyHash []byte // Argon2id hash of the auth key (NOT the encryption key)
	AuthKeySalt []byte // salt used to hash the auth key server-side
	PublicKey   []byte // member's X25519 public key (32 bytes); NULL until registered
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

// Role represents a member's permission level within a team.
type Role string

// Role values, ordered from most to least privileged.
const (
	RoleOwner    Role = "owner"
	RoleAdmin    Role = "admin"
	RoleMember   Role = "member"
	RoleReadOnly Role = "read-only"
)

// Team is a named group of accounts that share encrypted vaults.
type Team struct {
	ID        string
	Name      string
	OwnerID   string // account that created the team
	CreatedAt int64
}

// TeamMember links an account to a team with a role and their wrapped content key.
// WrappedKey is the team vault content key encrypted to this member's public key
// (X25519/NaCl box, same format as key_wrap.go in the desktop client).
// The server never holds an unwrapped content key.
type TeamMember struct {
	TeamID     string
	AccountID  string
	Role       Role
	WrappedKey []byte // opaque; set when the member is added to a vault
	PublicKey  []byte // member's X25519 public key (32 bytes, stored for key-wrapping by other clients)
	JoinedAt   int64
}

// TeamVault links an encrypted vault item collection to a team.
// ContentKeyVersion increments each time the vault content key is rotated
// (i.e. on member revocation). Clients use this to detect staleness.
type TeamVault struct {
	ID                string
	TeamID            string
	Name              string
	ContentKeyVersion int
	CreatedAt         int64
}

// AuditEvent is a metadata-only record of a security-relevant action.
// It never contains plaintext vault data or session content.
type AuditEvent struct {
	ID         string
	TeamID     string // empty for account-level events
	AccountID  string // actor
	Action     string // e.g. "login", "member.add", "vault.access", "role.change"
	ResourceID string // e.g. team ID, vault ID, target account ID
	OccurredAt int64
}

// Store is the persistence interface. Both Postgres and SQLite implement it.
type Store interface {
	// Accounts
	CreateAccount(ctx context.Context, a Account) error
	GetAccountByEmail(ctx context.Context, email string) (Account, error)
	GetAccountByID(ctx context.Context, id string) (Account, error)
	SetAccountPublicKey(ctx context.Context, accountID string, pubKey []byte) error

	// Sessions
	CreateSession(ctx context.Context, s Session) error
	GetSession(ctx context.Context, token string) (Session, error)
	DeleteSession(ctx context.Context, token string) error

	// VaultItems
	UpsertVaultItem(ctx context.Context, item VaultItem) error
	GetVaultItems(ctx context.Context, accountID string) ([]VaultItem, error)
	DeleteVaultItem(ctx context.Context, id, accountID string) error

	// Teams
	CreateTeam(ctx context.Context, t Team) error
	GetTeam(ctx context.Context, teamID string) (Team, error)
	DeleteTeam(ctx context.Context, teamID string) error
	ListTeams(ctx context.Context, accountID string) ([]Team, error) // teams the account belongs to

	// TeamMembers
	AddTeamMember(ctx context.Context, m TeamMember) error
	GetTeamMember(ctx context.Context, teamID, accountID string) (TeamMember, error)
	UpdateTeamMemberRole(ctx context.Context, teamID, accountID string, role Role) error
	RemoveTeamMember(ctx context.Context, teamID, accountID string) error
	ListTeamMembers(ctx context.Context, teamID string) ([]TeamMember, error)

	// TeamVaults
	CreateTeamVault(ctx context.Context, v TeamVault) error
	GetTeamVault(ctx context.Context, vaultID string) (TeamVault, error)
	ListTeamVaults(ctx context.Context, teamID string) ([]TeamVault, error)
	IncrementVaultKeyVersion(ctx context.Context, vaultID string) error // called on member revocation

	// Audit
	AppendAuditEvent(ctx context.Context, e AuditEvent) error
	ListAuditEvents(ctx context.Context, teamID string, limit int) ([]AuditEvent, error)

	// Housekeeping
	Close() error
}
