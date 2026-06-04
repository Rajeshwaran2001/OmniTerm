package server

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"github.com/omniterm/server/internal/auth"
	"github.com/omniterm/server/internal/rbac"
	"github.com/omniterm/server/internal/store"
)

// maxTeamBodyBytes caps team endpoint request bodies. Team payloads (names and
// 32-byte keys, base64-encoded) are small, so 64 KiB is generous.
const maxTeamBodyBytes = 64 * 1024

// x25519KeyLen is the byte length of an X25519 public key.
const x25519KeyLen = 32

// Audit action strings. Centralized so callers cannot drift.
const (
	auditTeamCreate      = "team.create"
	auditTeamDelete      = "team.delete"
	auditMemberAdd       = "member.add"
	auditMemberRemove    = "member.remove"
	auditRoleChange      = "role.change"
	auditVaultCreate     = "vault.create"
	auditAccountRegister = "account.register"
	auditAccountLogin    = "account.login"
	auditAccountKeySet   = "account.key_register"
	auditVaultPush       = "vault.push"
	auditVaultPull       = "vault.pull"
	auditVaultItemDelete = "vault.item_delete"
)

// teamResponse is the wire shape of a team.
type teamResponse struct {
	ID        string `json:"id"`
	Name      string `json:"name"`
	OwnerID   string `json:"owner_id"`
	CreatedAt int64  `json:"created_at"`
}

// memberResponse is the wire shape of a team member. PublicKey is base64 so
// other members can wrap content keys to this member. WrappedKey is never
// returned in a list — it is per-recipient and only meaningful to its owner.
type memberResponse struct {
	AccountID string `json:"account_id"`
	Role      string `json:"role"`
	PublicKey string `json:"public_key"` // base64
	JoinedAt  int64  `json:"joined_at"`
}

// vaultResponse is the wire shape of a team vault.
type vaultResponse struct {
	ID                string `json:"id"`
	TeamID            string `json:"team_id"`
	Name              string `json:"name"`
	ContentKeyVersion int    `json:"content_key_version"`
	CreatedAt         int64  `json:"created_at"`
}

// requireMember loads the caller's membership in teamID. It writes a 403 and
// returns ok=false when the caller is not a member (or 500 on a store error).
// The accountID is taken from context only — never from the request.
func (s *Server) requireMember(w http.ResponseWriter, r *http.Request, teamID string) (store.TeamMember, bool) {
	accountID := auth.AccountIDFromContext(r.Context())
	if accountID == "" {
		writeError(w, http.StatusUnauthorized, "unauthorized")
		return store.TeamMember{}, false
	}
	m, err := s.store.GetTeamMember(r.Context(), teamID, accountID)
	if errors.Is(err, store.ErrNotFound) {
		writeError(w, http.StatusForbidden, "forbidden")
		return store.TeamMember{}, false
	}
	if err != nil {
		writeError(w, http.StatusInternalServerError, "internal error")
		return store.TeamMember{}, false
	}
	return m, true
}

// emitAudit records a metadata-only audit event. A storage failure is logged
// implicitly by returning it to the caller, but handlers treat audit failures
// as best-effort and do not fail the request once the mutation has committed.
func (s *Server) emitAudit(ctx context.Context, teamID, accountID, action, resourceID string) {
	_ = s.store.AppendAuditEvent(ctx, store.AuditEvent{
		ID:         uuid.NewString(),
		TeamID:     teamID,
		AccountID:  accountID,
		Action:     action,
		ResourceID: resourceID,
		OccurredAt: time.Now().Unix(),
	})
}

// decodeTeamBody enforces the team body-size limit and decodes JSON into dst.
// On failure it writes a 400 and returns ok=false.
func decodeTeamBody(w http.ResponseWriter, r *http.Request, dst any) bool {
	r.Body = http.MaxBytesReader(w, r.Body, maxTeamBodyBytes)
	defer func() { _ = r.Body.Close() }()

	dec := json.NewDecoder(r.Body)
	dec.DisallowUnknownFields()
	if err := dec.Decode(dst); err != nil {
		var maxErr *http.MaxBytesError
		if errors.As(err, &maxErr) {
			writeError(w, http.StatusRequestEntityTooLarge, "request body too large")
			return false
		}
		if errors.Is(err, io.EOF) {
			writeError(w, http.StatusBadRequest, "empty request body")
			return false
		}
		writeError(w, http.StatusBadRequest, "invalid request body")
		return false
	}
	return true
}

// handleCreateTeam creates a team owned by the caller and adds the caller as its
// owner. Body: {"name":"..."}.
func (s *Server) handleCreateTeam(w http.ResponseWriter, r *http.Request) {
	accountID := auth.AccountIDFromContext(r.Context())
	if accountID == "" {
		writeError(w, http.StatusUnauthorized, "unauthorized")
		return
	}

	var req struct {
		Name string `json:"name"`
	}
	if !decodeTeamBody(w, r, &req) {
		return
	}
	if req.Name == "" {
		writeError(w, http.StatusBadRequest, "name is required")
		return
	}

	now := time.Now().Unix()
	team := store.Team{
		ID:        uuid.NewString(),
		Name:      req.Name,
		OwnerID:   accountID,
		CreatedAt: now,
	}
	if err := s.store.CreateTeam(r.Context(), team); err != nil {
		writeError(w, http.StatusInternalServerError, "internal error")
		return
	}
	// The creator joins as owner. They have no wrapped key yet (no vault).
	if err := s.store.AddTeamMember(r.Context(), store.TeamMember{
		TeamID:    team.ID,
		AccountID: accountID,
		Role:      store.RoleOwner,
		JoinedAt:  now,
	}); err != nil {
		writeError(w, http.StatusInternalServerError, "internal error")
		return
	}

	s.emitAudit(r.Context(), team.ID, accountID, auditTeamCreate, team.ID)
	writeJSON(w, http.StatusOK, teamResponse{
		ID:        team.ID,
		Name:      team.Name,
		OwnerID:   team.OwnerID,
		CreatedAt: team.CreatedAt,
	})
}

// handleListTeams returns every team the caller belongs to.
func (s *Server) handleListTeams(w http.ResponseWriter, r *http.Request) {
	accountID := auth.AccountIDFromContext(r.Context())
	if accountID == "" {
		writeError(w, http.StatusUnauthorized, "unauthorized")
		return
	}
	teams, err := s.store.ListTeams(r.Context(), accountID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "internal error")
		return
	}
	out := make([]teamResponse, 0, len(teams))
	for _, t := range teams {
		out = append(out, teamResponse{ID: t.ID, Name: t.Name, OwnerID: t.OwnerID, CreatedAt: t.CreatedAt})
	}
	writeJSON(w, http.StatusOK, map[string][]teamResponse{"teams": out})
}

// handleDeleteTeam deletes a team and cascades to its members and vaults.
// Only the owner may delete. The cascade is performed by store.DeleteTeam via
// sequential deletes inside a transaction.
func (s *Server) handleDeleteTeam(w http.ResponseWriter, r *http.Request) {
	teamID := chi.URLParam(r, "teamID")
	member, ok := s.requireMember(w, r, teamID)
	if !ok {
		return
	}
	if !rbac.CanDeleteTeam(member.Role) {
		writeError(w, http.StatusForbidden, "forbidden")
		return
	}
	if err := s.store.DeleteTeam(r.Context(), teamID); err != nil {
		if errors.Is(err, store.ErrNotFound) {
			writeError(w, http.StatusNotFound, "team not found")
			return
		}
		writeError(w, http.StatusInternalServerError, "internal error")
		return
	}
	s.emitAudit(r.Context(), teamID, member.AccountID, auditTeamDelete, teamID)
	w.WriteHeader(http.StatusNoContent)
}

// handleAddMember adds a member to a team. Owner/admin only. The new member's
// role may not exceed the actor's. public_key must decode to exactly 32 bytes;
// wrapped_key is stored opaquely.
func (s *Server) handleAddMember(w http.ResponseWriter, r *http.Request) {
	teamID := chi.URLParam(r, "teamID")
	actor, ok := s.requireMember(w, r, teamID)
	if !ok {
		return
	}
	if !rbac.CanManageMembers(actor.Role) {
		writeError(w, http.StatusForbidden, "forbidden")
		return
	}

	var req struct {
		AccountID  string `json:"account_id"`
		PublicKey  string `json:"public_key"`  // base64, 32 bytes
		WrappedKey string `json:"wrapped_key"` // base64, opaque
		Role       string `json:"role"`        // optional; defaults to member
	}
	if !decodeTeamBody(w, r, &req) {
		return
	}
	if req.AccountID == "" {
		writeError(w, http.StatusBadRequest, "account_id is required")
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

	// Verify the submitted public_key matches the key the invitee registered on
	// their account. This prevents a malicious-but-authorized admin from
	// substituting their own public key so future re-wraps encrypt the content
	// key to the admin rather than the invited member (MEDIUM-1 fix).
	invitee, err := s.store.GetAccountByID(r.Context(), req.AccountID)
	if errors.Is(err, store.ErrNotFound) {
		writeError(w, http.StatusNotFound, "account not found")
		return
	}
	if err != nil {
		writeError(w, http.StatusInternalServerError, "internal error")
		return
	}
	if len(invitee.PublicKey) == 0 {
		writeError(w, http.StatusBadRequest, "invitee has not registered a public key")
		return
	}
	if string(invitee.PublicKey) != string(pub) {
		writeError(w, http.StatusBadRequest, "public_key does not match the account's registered key")
		return
	}

	if req.WrappedKey == "" {
		writeError(w, http.StatusBadRequest, "wrapped_key is required")
		return
	}
	wrapped, err := base64.StdEncoding.DecodeString(req.WrappedKey)
	if err != nil {
		writeError(w, http.StatusBadRequest, "wrapped_key is not valid base64")
		return
	}

	role := store.RoleMember
	if req.Role != "" {
		role = store.Role(req.Role)
	}
	if !rbac.CanManageRole(actor.Role, role) {
		writeError(w, http.StatusForbidden, "forbidden")
		return
	}

	if err := s.store.AddTeamMember(r.Context(), store.TeamMember{
		TeamID:     teamID,
		AccountID:  req.AccountID,
		Role:       role,
		WrappedKey: wrapped,
		PublicKey:  pub,
		JoinedAt:   time.Now().Unix(),
	}); err != nil {
		writeError(w, http.StatusInternalServerError, "internal error")
		return
	}

	s.emitAudit(r.Context(), teamID, actor.AccountID, auditMemberAdd, req.AccountID)
	w.WriteHeader(http.StatusNoContent)
}

// handleListMembers returns the team's members. Any member may list. Each
// member's public_key is included (base64) for content-key wrapping.
func (s *Server) handleListMembers(w http.ResponseWriter, r *http.Request) {
	teamID := chi.URLParam(r, "teamID")
	if _, ok := s.requireMember(w, r, teamID); !ok {
		return
	}
	members, err := s.store.ListTeamMembers(r.Context(), teamID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "internal error")
		return
	}
	out := make([]memberResponse, 0, len(members))
	for _, m := range members {
		out = append(out, memberResponse{
			AccountID: m.AccountID,
			Role:      string(m.Role),
			PublicKey: base64.StdEncoding.EncodeToString(m.PublicKey),
			JoinedAt:  m.JoinedAt,
		})
	}
	writeJSON(w, http.StatusOK, map[string][]memberResponse{"members": out})
}

// handleGetMemberWrappedKey returns the caller's own wrapped content key for a
// team. A member may fetch ONLY their own key: the wrapped key is per-recipient
// and meaningless to anyone else, but returning another member's wrapped key
// would leak metadata, so the path accountID must equal the caller's.
func (s *Server) handleGetMemberWrappedKey(w http.ResponseWriter, r *http.Request) {
	teamID := chi.URLParam(r, "teamID")
	targetID := chi.URLParam(r, "accountID")
	member, ok := s.requireMember(w, r, teamID)
	if !ok {
		return
	}
	if targetID != member.AccountID {
		writeError(w, http.StatusForbidden, "forbidden")
		return
	}
	if len(member.WrappedKey) == 0 {
		writeError(w, http.StatusNotFound, "no wrapped key for this member")
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{
		"wrapped_key": base64.StdEncoding.EncodeToString(member.WrappedKey),
	})
}

// handleUpdateMemberRole changes a member's role. Owner/admin only; no
// self-escalation. Demoting the sole owner is rejected with 409.
func (s *Server) handleUpdateMemberRole(w http.ResponseWriter, r *http.Request) {
	teamID := chi.URLParam(r, "teamID")
	targetID := chi.URLParam(r, "accountID")
	actor, ok := s.requireMember(w, r, teamID)
	if !ok {
		return
	}
	if !rbac.CanManageMembers(actor.Role) {
		writeError(w, http.StatusForbidden, "forbidden")
		return
	}

	var req struct {
		Role string `json:"role"`
	}
	if !decodeTeamBody(w, r, &req) {
		return
	}
	newRole := store.Role(req.Role)
	if !rbac.CanManageRole(actor.Role, newRole) {
		writeError(w, http.StatusForbidden, "forbidden")
		return
	}

	target, err := s.store.GetTeamMember(r.Context(), teamID, targetID)
	if errors.Is(err, store.ErrNotFound) {
		writeError(w, http.StatusNotFound, "member not found")
		return
	}
	if err != nil {
		writeError(w, http.StatusInternalServerError, "internal error")
		return
	}

	// An actor may not change the role of someone at an equal or higher rank.
	// (Self-demotion by the owner is caught by the last-owner guard below.)
	if !rbac.CanManageRole(actor.Role, target.Role) {
		writeError(w, http.StatusForbidden, "forbidden")
		return
	}

	// Changing the role of the only owner would leave the team ownerless.
	if target.Role == store.RoleOwner && newRole != store.RoleOwner {
		hasOther, err := s.hasOtherOwner(r.Context(), teamID, targetID)
		if err != nil {
			writeError(w, http.StatusInternalServerError, "internal error")
			return
		}
		if !hasOther {
			writeError(w, http.StatusConflict, "cannot demote the last owner")
			return
		}
	}

	if err := s.store.UpdateTeamMemberRole(r.Context(), teamID, targetID, newRole); err != nil {
		if errors.Is(err, store.ErrNotFound) {
			writeError(w, http.StatusNotFound, "member not found")
			return
		}
		writeError(w, http.StatusInternalServerError, "internal error")
		return
	}

	s.emitAudit(r.Context(), teamID, actor.AccountID, auditRoleChange, targetID)
	w.WriteHeader(http.StatusNoContent)
}

// handleRemoveMember removes a member. Owner/admin may remove anyone whose role
// is at or below their own; any member may remove themselves (self-leave).
// Removing the last owner is rejected with 409. On success every team vault's
// content key version is bumped so remaining clients re-wrap the content key.
func (s *Server) handleRemoveMember(w http.ResponseWriter, r *http.Request) {
	teamID := chi.URLParam(r, "teamID")
	targetID := chi.URLParam(r, "accountID")
	actor, ok := s.requireMember(w, r, teamID)
	if !ok {
		return
	}

	isSelf := actor.AccountID == targetID
	target, err := s.store.GetTeamMember(r.Context(), teamID, targetID)
	if errors.Is(err, store.ErrNotFound) {
		writeError(w, http.StatusNotFound, "member not found")
		return
	}
	if err != nil {
		writeError(w, http.StatusInternalServerError, "internal error")
		return
	}

	if !isSelf {
		// Managers may only remove members at or below their own privilege.
		if !rbac.CanManageRole(actor.Role, target.Role) {
			writeError(w, http.StatusForbidden, "forbidden")
			return
		}
	}

	// Never leave a team without an owner.
	if target.Role == store.RoleOwner {
		hasOther, err := s.hasOtherOwner(r.Context(), teamID, targetID)
		if err != nil {
			writeError(w, http.StatusInternalServerError, "internal error")
			return
		}
		if !hasOther {
			writeError(w, http.StatusConflict, "cannot remove the last owner")
			return
		}
	}

	if err := s.store.RemoveTeamMember(r.Context(), teamID, targetID); err != nil {
		if errors.Is(err, store.ErrNotFound) {
			writeError(w, http.StatusNotFound, "member not found")
			return
		}
		writeError(w, http.StatusInternalServerError, "internal error")
		return
	}

	// Rotate every vault's content key version: remaining clients must re-wrap
	// the content key and exclude the removed member.
	vaults, err := s.store.ListTeamVaults(r.Context(), teamID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "internal error")
		return
	}
	for _, v := range vaults {
		if err := s.store.IncrementVaultKeyVersion(r.Context(), v.ID); err != nil {
			writeError(w, http.StatusInternalServerError, "internal error")
			return
		}
	}

	s.emitAudit(r.Context(), teamID, actor.AccountID, auditMemberRemove, targetID)
	w.WriteHeader(http.StatusNoContent)
}

// hasOtherOwner reports whether the team has an owner other than excludeID.
func (s *Server) hasOtherOwner(ctx context.Context, teamID, excludeID string) (bool, error) {
	members, err := s.store.ListTeamMembers(ctx, teamID)
	if err != nil {
		return false, err
	}
	for _, m := range members {
		if m.Role == store.RoleOwner && m.AccountID != excludeID {
			return true, nil
		}
	}
	return false, nil
}

// handleCreateTeamVault creates a vault for a team. Requires write access
// (>= member). Body: {"name":"..."}. Response includes the new vault ID.
func (s *Server) handleCreateTeamVault(w http.ResponseWriter, r *http.Request) {
	teamID := chi.URLParam(r, "teamID")
	actor, ok := s.requireMember(w, r, teamID)
	if !ok {
		return
	}
	if !rbac.CanWrite(actor.Role) {
		writeError(w, http.StatusForbidden, "forbidden")
		return
	}

	var req struct {
		Name string `json:"name"`
	}
	if !decodeTeamBody(w, r, &req) {
		return
	}
	if req.Name == "" {
		writeError(w, http.StatusBadRequest, "name is required")
		return
	}

	vault := store.TeamVault{
		ID:                uuid.NewString(),
		TeamID:            teamID,
		Name:              req.Name,
		ContentKeyVersion: 1,
		CreatedAt:         time.Now().Unix(),
	}
	if err := s.store.CreateTeamVault(r.Context(), vault); err != nil {
		writeError(w, http.StatusInternalServerError, "internal error")
		return
	}

	s.emitAudit(r.Context(), teamID, actor.AccountID, auditVaultCreate, vault.ID)
	writeJSON(w, http.StatusOK, vaultResponse{
		ID:                vault.ID,
		TeamID:            vault.TeamID,
		Name:              vault.Name,
		ContentKeyVersion: vault.ContentKeyVersion,
		CreatedAt:         vault.CreatedAt,
	})
}

// handleListTeamVaults returns the team's vaults. Any member may list.
func (s *Server) handleListTeamVaults(w http.ResponseWriter, r *http.Request) {
	teamID := chi.URLParam(r, "teamID")
	if _, ok := s.requireMember(w, r, teamID); !ok {
		return
	}
	vaults, err := s.store.ListTeamVaults(r.Context(), teamID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "internal error")
		return
	}
	out := make([]vaultResponse, 0, len(vaults))
	for _, v := range vaults {
		out = append(out, vaultResponse{
			ID:                v.ID,
			TeamID:            v.TeamID,
			Name:              v.Name,
			ContentKeyVersion: v.ContentKeyVersion,
			CreatedAt:         v.CreatedAt,
		})
	}
	writeJSON(w, http.StatusOK, map[string][]vaultResponse{"vaults": out})
}
