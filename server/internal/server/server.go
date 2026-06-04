// Package server wires the HTTP layer for the OmniTerm sync server: a Chi
// router with standard middleware and the /health and /auth routes. It holds
// no secrets and never logs request bodies.
package server

import (
	"encoding/json"
	"errors"
	"io"
	"net/http"

	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"

	"github.com/omniterm/server/internal/auth"
	"github.com/omniterm/server/internal/store"
)

// Version is the server version reported by /health.
const Version = "0.1.0"

// maxBodyBytes caps request bodies to defend against memory-exhaustion.
const maxBodyBytes = 64 * 1024

// Server holds the dependencies for the HTTP handlers.
type Server struct {
	store store.Store
}

// New constructs a Server backed by the given store.
func New(st store.Store) *Server {
	return &Server{store: st}
}

// Handler builds the Chi router with middleware and routes registered.
func (s *Server) Handler() http.Handler {
	r := chi.NewRouter()
	r.Use(middleware.RequestID)
	r.Use(middleware.RealIP)
	r.Use(middleware.Logger)
	r.Use(middleware.Recoverer)

	r.Get("/health", s.handleHealth)
	r.Post("/auth/register", s.handleRegister)
	r.Post("/auth/login", s.handleLogin)

	// Authenticated sync routes. RequireAuth injects the account ID into the
	// request context; the handlers scope every store call to it.
	r.Group(func(r chi.Router) {
		r.Use(auth.RequireAuth(s.store))
		r.Post("/sync/push", s.handleSyncPush)
		r.Get("/sync/pull", s.handleSyncPull)
		r.Delete("/sync/items/{id}", s.handleSyncDelete)

		// Account public-key directory (Phase 7). Lets a client publish its
		// X25519 public key and look up an invitee's by email.
		r.Get("/accounts/me", s.handleMe)
		r.Post("/accounts/public-key", s.handleSetPublicKey)
		r.Get("/accounts/lookup", s.handleLookupAccount)

		// Team routes (Phase 7).
		r.Post("/teams", s.handleCreateTeam)
		r.Get("/teams", s.handleListTeams)
		r.Delete("/teams/{teamID}", s.handleDeleteTeam)
		r.Post("/teams/{teamID}/members", s.handleAddMember)
		r.Get("/teams/{teamID}/members", s.handleListMembers)
		r.Get("/teams/{teamID}/members/{accountID}/key", s.handleGetMemberWrappedKey)
		r.Patch("/teams/{teamID}/members/{accountID}", s.handleUpdateMemberRole)
		r.Delete("/teams/{teamID}/members/{accountID}", s.handleRemoveMember)
		r.Post("/teams/{teamID}/vaults", s.handleCreateTeamVault)
		r.Get("/teams/{teamID}/vaults", s.handleListTeamVaults)
		r.Get("/teams/{teamID}/audit", s.handleListAuditEvents)
	})

	return r
}

// credentialsRequest is the shared body shape for register and login.
type credentialsRequest struct {
	Email   string `json:"email"`
	AuthKey string `json:"auth_key"`
}

type sessionResponse struct {
	SessionToken string `json:"session_token"`
}

type errorResponse struct {
	Error string `json:"error"`
}

func (s *Server) handleHealth(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, map[string]string{
		"status":  "ok",
		"version": Version,
	})
}

func (s *Server) handleRegister(w http.ResponseWriter, r *http.Request) {
	req, ok := decodeCredentials(w, r)
	if !ok {
		return
	}

	token, err := auth.Register(r.Context(), s.store, req.Email, req.AuthKey)
	switch {
	case errors.Is(err, auth.ErrInvalidEmail):
		writeError(w, http.StatusBadRequest, "invalid email")
		return
	case errors.Is(err, auth.ErrEmailTaken):
		writeError(w, http.StatusConflict, "email already registered")
		return
	case err != nil:
		writeError(w, http.StatusInternalServerError, "internal error")
		return
	}

	if acct, err := s.store.GetAccountByEmail(r.Context(), req.Email); err == nil {
		s.emitAudit(r.Context(), "", acct.ID, auditAccountRegister, acct.ID)
	}
	writeJSON(w, http.StatusOK, sessionResponse{SessionToken: token})
}

func (s *Server) handleLogin(w http.ResponseWriter, r *http.Request) {
	req, ok := decodeCredentials(w, r)
	if !ok {
		return
	}

	token, err := auth.Login(r.Context(), s.store, req.Email, req.AuthKey)
	switch {
	case errors.Is(err, auth.ErrInvalidCredentials):
		writeError(w, http.StatusUnauthorized, "invalid credentials")
		return
	case err != nil:
		writeError(w, http.StatusInternalServerError, "internal error")
		return
	}

	if acct, err := s.store.GetAccountByEmail(r.Context(), req.Email); err == nil {
		s.emitAudit(r.Context(), "", acct.ID, auditAccountLogin, acct.ID)
	}
	writeJSON(w, http.StatusOK, sessionResponse{SessionToken: token})
}

// decodeCredentials enforces the body-size limit, decodes the JSON body, and
// requires both fields to be non-empty. On failure it writes a 400 and returns
// ok=false.
func decodeCredentials(w http.ResponseWriter, r *http.Request) (credentialsRequest, bool) {
	r.Body = http.MaxBytesReader(w, r.Body, maxBodyBytes)
	defer func() { _ = r.Body.Close() }()

	var req credentialsRequest
	dec := json.NewDecoder(r.Body)
	dec.DisallowUnknownFields()
	if err := dec.Decode(&req); err != nil {
		if errors.Is(err, io.EOF) {
			writeError(w, http.StatusBadRequest, "empty request body")
		} else {
			writeError(w, http.StatusBadRequest, "invalid request body")
		}
		return credentialsRequest{}, false
	}
	if req.Email == "" || req.AuthKey == "" {
		writeError(w, http.StatusBadRequest, "email and auth_key are required")
		return credentialsRequest{}, false
	}
	return req, true
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	// Encoding a fixed-shape struct/map cannot fail in practice; if it does the
	// header is already sent, so there is nothing useful to do but drop it.
	_ = json.NewEncoder(w).Encode(v)
}

func writeError(w http.ResponseWriter, status int, msg string) {
	writeJSON(w, status, errorResponse{Error: msg})
}
