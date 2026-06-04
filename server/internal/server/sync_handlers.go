package server

import (
	"encoding/base64"
	"encoding/json"
	"errors"
	"io"
	"net/http"

	"github.com/go-chi/chi/v5"

	"github.com/omniterm/server/internal/auth"
	"github.com/omniterm/server/internal/store"
)

// maxSyncBodyBytes caps the /sync/push body at 1 MiB — larger than the auth
// endpoints because vault items can accumulate.
const maxSyncBodyBytes = 1 << 20

// syncItem is the wire shape of a vault item for push and pull. Ciphertext is
// base64-encoded; the server never decodes its meaning, only its encoding.
type syncItem struct {
	ID         string `json:"id"`
	Ciphertext string `json:"ciphertext"` // base64
	UpdatedAt  int64  `json:"updated_at"`
}

// handleSyncPush accepts a JSON array of encrypted vault items and upserts each
// one for the authenticated account. Last-write-wins by primary key.
func (s *Server) handleSyncPush(w http.ResponseWriter, r *http.Request) {
	accountID := auth.AccountIDFromContext(r.Context())
	if accountID == "" {
		writeError(w, http.StatusUnauthorized, "unauthorized")
		return
	}

	r.Body = http.MaxBytesReader(w, r.Body, maxSyncBodyBytes)
	defer func() { _ = r.Body.Close() }()

	var items []syncItem
	dec := json.NewDecoder(r.Body)
	dec.DisallowUnknownFields()
	if err := dec.Decode(&items); err != nil {
		var maxErr *http.MaxBytesError
		if errors.As(err, &maxErr) {
			writeError(w, http.StatusRequestEntityTooLarge, "request body too large")
			return
		}
		if errors.Is(err, io.EOF) {
			writeError(w, http.StatusBadRequest, "empty request body")
			return
		}
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}

	synced := 0
	for _, it := range items {
		if it.ID == "" {
			writeError(w, http.StatusBadRequest, "item id is required")
			return
		}
		if it.UpdatedAt <= 0 {
			writeError(w, http.StatusBadRequest, "item updated_at must be positive")
			return
		}
		if it.Ciphertext == "" {
			writeError(w, http.StatusBadRequest, "item ciphertext is required")
			return
		}
		raw, err := base64.StdEncoding.DecodeString(it.Ciphertext)
		if err != nil {
			writeError(w, http.StatusBadRequest, "item ciphertext is not valid base64")
			return
		}
		if err := s.store.UpsertVaultItem(r.Context(), store.VaultItem{
			ID:         it.ID,
			AccountID:  accountID,
			Ciphertext: raw,
			UpdatedAt:  it.UpdatedAt,
		}); err != nil {
			writeError(w, http.StatusInternalServerError, "internal error")
			return
		}
		synced++
	}

	s.emitAudit(r.Context(), "", accountID, auditVaultPush, "")
	writeJSON(w, http.StatusOK, map[string]int{"synced": synced})
}

// handleSyncPull returns every vault item for the authenticated account, with
// ciphertext re-encoded as base64.
func (s *Server) handleSyncPull(w http.ResponseWriter, r *http.Request) {
	accountID := auth.AccountIDFromContext(r.Context())
	if accountID == "" {
		writeError(w, http.StatusUnauthorized, "unauthorized")
		return
	}

	stored, err := s.store.GetVaultItems(r.Context(), accountID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "internal error")
		return
	}

	items := make([]syncItem, 0, len(stored))
	for _, it := range stored {
		items = append(items, syncItem{
			ID:         it.ID,
			Ciphertext: base64.StdEncoding.EncodeToString(it.Ciphertext),
			UpdatedAt:  it.UpdatedAt,
		})
	}

	s.emitAudit(r.Context(), "", accountID, auditVaultPull, "")
	writeJSON(w, http.StatusOK, map[string][]syncItem{"items": items})
}

// handleSyncDelete removes a single vault item by URL id, scoped to the
// authenticated account. The store enforces the account_id match.
func (s *Server) handleSyncDelete(w http.ResponseWriter, r *http.Request) {
	accountID := auth.AccountIDFromContext(r.Context())
	if accountID == "" {
		writeError(w, http.StatusUnauthorized, "unauthorized")
		return
	}

	id := chi.URLParam(r, "id")
	if id == "" {
		writeError(w, http.StatusBadRequest, "item id is required")
		return
	}

	err := s.store.DeleteVaultItem(r.Context(), id, accountID)
	if errors.Is(err, store.ErrNotFound) {
		writeError(w, http.StatusNotFound, "item not found")
		return
	}
	if err != nil {
		writeError(w, http.StatusInternalServerError, "internal error")
		return
	}

	s.emitAudit(r.Context(), "", accountID, auditVaultItemDelete, id)
	w.WriteHeader(http.StatusNoContent)
}
