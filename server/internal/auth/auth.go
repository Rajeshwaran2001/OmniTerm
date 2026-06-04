// Package auth implements the account/session business logic for the OmniTerm
// sync server. It is zero-knowledge by design: it only ever sees the
// client-derived auth key (proof of identity), never the encryption key or the
// master password, and stores only a server-side hash of the auth key.
package auth

import (
	"context"
	"crypto/rand"
	"crypto/subtle"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/google/uuid"
	"golang.org/x/crypto/argon2"

	"github.com/omniterm/server/internal/store"
)

// ErrInvalidCredentials is returned by Login for both an unknown email and a
// bad auth key. The two cases are deliberately indistinguishable to avoid
// leaking which accounts exist.
var ErrInvalidCredentials = errors.New("invalid credentials")

// ErrEmailTaken is returned by Register when the email already has an account.
var ErrEmailTaken = errors.New("email already registered")

// ErrInvalidEmail is returned when an email fails basic validation.
var ErrInvalidEmail = errors.New("invalid email")

const (
	// SessionTTLDays is how long an issued session token remains valid.
	SessionTTLDays = 30

	// maxEmailLen is the maximum accepted email length (RFC 5321 limit).
	maxEmailLen = 254

	// Server-side Argon2id parameters for hashing the auth key. These are
	// lighter than the client's vault KDF because this hashing protects against
	// a DB breach (so an attacker can't replay stored hashes), not against a
	// brute-force of a low-entropy password — the client KDF already did that.
	argonTime    = 2
	argonMemory  = 32 * 1024 // KiB == 32 MiB
	argonThreads = 1
	argonKeyLen  = 32
	saltLen      = 16
)

// dummySalt and dummyHash are precomputed once at init time. They are used in
// the unknown-email path of Login to perform the same amount of Argon2id work
// as a real comparison, preventing timing-based email enumeration.
var (
	dummySalt [saltLen]byte
	dummyHash []byte
)

func init() {
	if _, err := rand.Read(dummySalt[:]); err != nil {
		panic("auth: failed to seed dummy salt: " + err.Error())
	}
	dummyHash = hashAuthKey("", dummySalt[:])
}

// Register validates the email, hashes the client-derived auth key server-side
// (Argon2id), persists a new account, and returns a fresh session token.
//
// authKey is the CLIENT-DERIVED auth key, NOT the encryption key. The server
// hashes it again so a DB breach does not let anyone authenticate by replaying
// stored material without first redoing the client KDF.
func Register(ctx context.Context, st store.Store, email, authKey string) (sessionToken string, err error) {
	email, err = normalizeEmail(email)
	if err != nil {
		return "", err
	}

	// Reject if the email already exists.
	if _, err := st.GetAccountByEmail(ctx, email); err == nil {
		return "", ErrEmailTaken
	} else if !errors.Is(err, store.ErrNotFound) {
		return "", fmt.Errorf("register lookup: %w", err)
	}

	salt := make([]byte, saltLen)
	if _, err := rand.Read(salt); err != nil {
		return "", fmt.Errorf("register salt: %w", err)
	}
	hash := hashAuthKey(authKey, salt)

	acct := store.Account{
		ID:          uuid.NewString(),
		Email:       email,
		AuthKeyHash: hash,
		AuthKeySalt: salt,
		CreatedAt:   time.Now().Unix(),
	}
	if err := st.CreateAccount(ctx, acct); err != nil {
		return "", fmt.Errorf("register create account: %w", err)
	}

	return issueSession(ctx, st, acct.ID)
}

// Login looks up the account by email, verifies the auth key against the stored
// hash in constant time, and returns a fresh session token. It returns
// ErrInvalidCredentials for an unknown email or a bad auth key.
func Login(ctx context.Context, st store.Store, email, authKey string) (sessionToken string, err error) {
	email, err = normalizeEmail(email)
	if err != nil {
		// Treat a malformed email as a credential failure, not a 400, so the
		// login surface does not reveal account-existence by error shape.
		return "", ErrInvalidCredentials
	}

	acct, err := st.GetAccountByEmail(ctx, email)
	if errors.Is(err, store.ErrNotFound) {
		// Perform the same Argon2id work as a real comparison so that an unknown
		// email takes the same wall time as a bad-key rejection, preventing
		// timing-based account-existence enumeration.
		candidate := hashAuthKey(authKey, dummySalt[:])
		subtle.ConstantTimeCompare(candidate, dummyHash) //nolint:errcheck — result intentionally discarded
		return "", ErrInvalidCredentials
	}
	if err != nil {
		return "", fmt.Errorf("login lookup: %w", err)
	}

	candidate := hashAuthKey(authKey, acct.AuthKeySalt)
	if subtle.ConstantTimeCompare(candidate, acct.AuthKeyHash) != 1 {
		return "", ErrInvalidCredentials
	}

	return issueSession(ctx, st, acct.ID)
}

// issueSession creates and persists a new session token for accountID.
func issueSession(ctx context.Context, st store.Store, accountID string) (string, error) {
	sess := store.Session{
		Token:     uuid.NewString(),
		AccountID: accountID,
		ExpiresAt: time.Now().Add(SessionTTLDays * 24 * time.Hour).Unix(),
	}
	if err := st.CreateSession(ctx, sess); err != nil {
		return "", fmt.Errorf("issue session: %w", err)
	}
	return sess.Token, nil
}

// hashAuthKey derives the server-side Argon2id hash of the auth key with the
// given salt. Deterministic for a fixed (authKey, salt) pair.
func hashAuthKey(authKey string, salt []byte) []byte {
	return argon2.IDKey([]byte(authKey), salt, argonTime, argonMemory, argonThreads, argonKeyLen)
}

// normalizeEmail trims, lower-cases, and validates an email. Validation is
// intentionally minimal: non-empty, contains '@', within the length limit.
func normalizeEmail(email string) (string, error) {
	email = strings.ToLower(strings.TrimSpace(email))
	if email == "" || len(email) > maxEmailLen || !strings.Contains(email, "@") {
		return "", ErrInvalidEmail
	}
	return email, nil
}
