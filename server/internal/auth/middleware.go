package auth

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"strings"

	"github.com/omniterm/server/internal/store"
)

// contextKey is an unexported type for context keys defined in this package, so
// they cannot collide with keys from other packages.
type contextKey string

// accountIDKey is the context key under which the authenticated account ID is
// stored by RequireAuth.
const accountIDKey contextKey = "accountID"

// bearerPrefix is the required prefix of the Authorization header value.
const bearerPrefix = "Bearer "

// AccountIDFromContext retrieves the authenticated account ID from the request
// context. Returns "" if not authenticated (caller must check).
func AccountIDFromContext(ctx context.Context) string {
	id, _ := ctx.Value(accountIDKey).(string)
	return id
}

// RequireAuth returns a Chi middleware that validates the Bearer token from the
// Authorization header. On success it injects the accountID into the context.
// On failure it responds 401 with JSON {"error":"unauthorized"}. The token is
// never logged.
func RequireAuth(st store.Store) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			header := r.Header.Get("Authorization")
			if !strings.HasPrefix(header, bearerPrefix) {
				writeUnauthorized(w)
				return
			}
			token := strings.TrimPrefix(header, bearerPrefix)
			if token == "" {
				writeUnauthorized(w)
				return
			}

			sess, err := st.GetSession(r.Context(), token)
			if errors.Is(err, store.ErrNotFound) {
				writeUnauthorized(w)
				return
			}
			if err != nil {
				writeInternalError(w)
				return
			}

			ctx := context.WithValue(r.Context(), accountIDKey, sess.AccountID)
			next.ServeHTTP(w, r.WithContext(ctx))
		})
	}
}

// writeUnauthorized writes a 401 JSON error. It deliberately does not echo the
// token or any request detail.
func writeUnauthorized(w http.ResponseWriter) {
	writeJSONError(w, http.StatusUnauthorized, "unauthorized")
}

// writeInternalError writes a 500 JSON error for an unexpected store failure.
func writeInternalError(w http.ResponseWriter) {
	writeJSONError(w, http.StatusInternalServerError, "internal error")
}

func writeJSONError(w http.ResponseWriter, status int, msg string) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(map[string]string{"error": msg})
}
