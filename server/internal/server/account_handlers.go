package server

import (
	"encoding/base64"
	"errors"
	"net/http"

	"github.com/omniterm/server/internal/auth"
	"github.com/omniterm/server/internal/store"
)

// handleSetPublicKey stores the caller's X25519 public key so other team members
// can wrap content keys to them. Body: {"public_key":"<base64, 32 bytes>"}.
//
// The public key is not a secret: it is half of a Diffie-Hellman pair and the
// server already stores it on team_members. Persisting it on the account lets a
// would-be inviter look the invitee up by email before any shared team exists.
func (s *Server) handleSetPublicKey(w http.ResponseWriter, r *http.Request) {
	accountID := auth.AccountIDFromContext(r.Context())
	if accountID == "" {
		writeError(w, http.StatusUnauthorized, "unauthorized")
		return
	}

	var req struct {
		PublicKey string `json:"public_key"`
	}
	if !decodeTeamBody(w, r, &req) {
		return
	}
	if req.PublicKey == "" {
		writeError(w, http.StatusBadRequest, "public_key is required")
		return
	}
	pub, err := base64.StdEncoding.DecodeString(req.PublicKey)
	if err != nil {
		writeError(w, http.StatusBadRequest, "public_key is not valid base64")
		return
	}
	if len(pub) != x25519KeyLen {
		writeError(w, http.StatusBadRequest, "public_key must be 32 bytes")
		return
	}

	if err := s.store.SetAccountPublicKey(r.Context(), accountID, pub); err != nil {
		if errors.Is(err, store.ErrNotFound) {
			writeError(w, http.StatusNotFound, "account not found")
			return
		}
		writeError(w, http.StatusInternalServerError, "internal error")
		return
	}
	s.emitAudit(r.Context(), "", accountID, auditAccountKeySet, accountID)
	w.WriteHeader(http.StatusNoContent)
}

// handleMe returns the authenticated caller's own account ID. This is the
// canonical way for a client to resolve its session identity without trusting
// the locally-cached email address in the sync config.
func (s *Server) handleMe(w http.ResponseWriter, r *http.Request) {
	accountID := auth.AccountIDFromContext(r.Context())
	if accountID == "" {
		writeError(w, http.StatusUnauthorized, "unauthorized")
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"account_id": accountID})
}

// accountLookupResponse is the wire shape returned by handleLookupAccount.
type accountLookupResponse struct {
	AccountID string `json:"account_id"`
	PublicKey string `json:"public_key"` // base64
}

// handleLookupAccount resolves an email to its account ID and registered X25519
// public key so the caller can wrap a content key to that invitee. Query:
// ?email=<email>. Returns 404 when the email is unknown OR has no public key
// registered — the two are deliberately indistinguishable from the client's
// view (both mean "you cannot invite them yet").
//
// Any authenticated caller may look up any email. This leaks only that an email
// has registered a public key, which is already implied by team membership; it
// never exposes auth material.
func (s *Server) handleLookupAccount(w http.ResponseWriter, r *http.Request) {
	if auth.AccountIDFromContext(r.Context()) == "" {
		writeError(w, http.StatusUnauthorized, "unauthorized")
		return
	}
	email := r.URL.Query().Get("email")
	if email == "" {
		writeError(w, http.StatusBadRequest, "email is required")
		return
	}

	acct, err := s.store.GetAccountByEmail(r.Context(), email)
	if errors.Is(err, store.ErrNotFound) {
		writeError(w, http.StatusNotFound, "account not found")
		return
	}
	if err != nil {
		writeError(w, http.StatusInternalServerError, "internal error")
		return
	}
	if len(acct.PublicKey) == 0 {
		writeError(w, http.StatusNotFound, "account has no registered public key")
		return
	}

	writeJSON(w, http.StatusOK, accountLookupResponse{
		AccountID: acct.ID,
		PublicKey: base64.StdEncoding.EncodeToString(acct.PublicKey),
	})
}
