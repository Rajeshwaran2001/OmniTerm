package server

import (
	"net/http"
	"strconv"

	"github.com/go-chi/chi/v5"

	"github.com/omniterm/server/internal/rbac"
)

// defaultAuditLimit is the number of audit events returned when no limit query
// param is supplied.
const defaultAuditLimit = 50

// maxAuditLimit caps the audit page size regardless of the requested limit.
const maxAuditLimit = 200

// auditEventResponse is the wire shape of an audit event. It contains only
// metadata — never plaintext vault data or session content.
type auditEventResponse struct {
	ID         string `json:"id"`
	TeamID     string `json:"team_id"`
	AccountID  string `json:"account_id"`
	Action     string `json:"action"`
	ResourceID string `json:"resource_id"`
	OccurredAt int64  `json:"occurred_at"`
}

// handleListAuditEvents returns a team's audit log. Owner/admin only. The limit
// query param defaults to 50 and is capped at 200.
func (s *Server) handleListAuditEvents(w http.ResponseWriter, r *http.Request) {
	teamID := chi.URLParam(r, "teamID")
	member, ok := s.requireMember(w, r, teamID)
	if !ok {
		return
	}
	if !rbac.CanManageMembers(member.Role) {
		writeError(w, http.StatusForbidden, "forbidden")
		return
	}

	limit := defaultAuditLimit
	if raw := r.URL.Query().Get("limit"); raw != "" {
		n, err := strconv.Atoi(raw)
		if err != nil || n <= 0 {
			writeError(w, http.StatusBadRequest, "limit must be a positive integer")
			return
		}
		limit = n
	}
	if limit > maxAuditLimit {
		limit = maxAuditLimit
	}

	events, err := s.store.ListAuditEvents(r.Context(), teamID, limit)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "internal error")
		return
	}
	out := make([]auditEventResponse, 0, len(events))
	for _, e := range events {
		out = append(out, auditEventResponse{
			ID:         e.ID,
			TeamID:     e.TeamID,
			AccountID:  e.AccountID,
			Action:     e.Action,
			ResourceID: e.ResourceID,
			OccurredAt: e.OccurredAt,
		})
	}
	writeJSON(w, http.StatusOK, map[string][]auditEventResponse{"events": out})
}
