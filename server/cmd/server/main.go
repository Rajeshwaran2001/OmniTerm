// Command server is the entry point for the OmniTerm sync server. It opens a
// store, builds the HTTP handler, and serves with graceful shutdown.
package main

import (
	"context"
	"flag"
	"fmt"
	"log"
	"net/http"
	"os/signal"
	"strings"
	"syscall"
	"time"

	"github.com/omniterm/server/internal/server"
	"github.com/omniterm/server/internal/store"
	"github.com/omniterm/server/internal/store/postgres"
	"github.com/omniterm/server/internal/store/sqlite"
)

const shutdownTimeout = 10 * time.Second

func main() {
	addr := flag.String("addr", ":8080", "HTTP listen address")
	db := flag.String("db", "omniterm.db", "database path (SQLite file) or postgres:// DSN")
	showVersion := flag.Bool("version", false, "print version and exit")
	flag.Parse()

	if *showVersion {
		fmt.Println(server.Version)
		return
	}

	st, err := openStore(*db)
	if err != nil {
		log.Fatalf("open store: %v", err)
	}
	defer func() {
		if err := st.Close(); err != nil {
			log.Printf("store close: %v", err)
		}
	}()

	srv := &http.Server{
		Addr:              *addr,
		Handler:           server.New(st).Handler(),
		ReadHeaderTimeout: 10 * time.Second,
	}

	if err := run(srv); err != nil {
		log.Fatalf("server: %v", err)
	}
}

// openStore selects a backend based on the db string. A postgres:// DSN selects
// the (stubbed) Postgres backend; anything else is treated as a SQLite path.
func openStore(db string) (store.Store, error) {
	if strings.HasPrefix(db, "postgres://") || strings.HasPrefix(db, "postgresql://") {
		return postgres.Open(db)
	}
	return sqlite.Open(db)
}

// run starts the HTTP server and blocks until a termination signal arrives,
// then shuts down gracefully within shutdownTimeout.
func run(srv *http.Server) error {
	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()

	errCh := make(chan error, 1)
	go func() {
		log.Printf("listening on %s", srv.Addr)
		if err := srv.ListenAndServe(); err != nil && err != http.ErrServerClosed {
			errCh <- fmt.Errorf("listen: %w", err)
			return
		}
		errCh <- nil
	}()

	select {
	case err := <-errCh:
		return err
	case <-ctx.Done():
		log.Println("shutting down")
		shutdownCtx, cancel := context.WithTimeout(context.Background(), shutdownTimeout)
		defer cancel()
		if err := srv.Shutdown(shutdownCtx); err != nil {
			return fmt.Errorf("shutdown: %w", err)
		}
		return nil
	}
}
