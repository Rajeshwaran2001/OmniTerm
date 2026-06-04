# OmniTerm Sync Server

An optional, self-hostable sync/team server for OmniTerm. The desktop client
works fully offline without it; this server adds account-based sync of
**encrypted** vault data across devices and (in later phases) team vaults.

This is a separate Go module (`github.com/omniterm/server`) and is licensed
under **AGPLv3** — see Licensing below.

> Phase 6 scaffold: `/health` plus the account layer (register, login). Sync
> endpoints are not implemented yet.

## Zero-knowledge design

The server is **zero-knowledge**. It stores only:

- a server-side **hash of the auth key** (never the password, never the
  encryption key),
- per-account salts and metadata,
- (later) ciphertext vault blobs and content keys *wrapped to member public
  keys*.

There is **no code path on the server that can decrypt user data**. A full
database breach exposes ciphertext and auth-key hashes only.

## The key split

The master password never leaves the device. On the client it is run through
**Argon2id with domain separation** to derive **two** independent values:

```
master password ──Argon2id──► encryption key   (stays on the device, decrypts the vault)
                 └─Argon2id──► auth key         (sent to the server to prove identity)
```

Only the **auth key** crosses the wire. The server then hashes the auth key
*again* (Argon2id, server-side salt) before storing it, so even a DB breach
does not yield a value an attacker can replay without redoing the client KDF.

Because the encryption key is never transmitted, the server cannot decrypt the
vault even in principle. Self-hosted and managed deployments run identical
crypto — there is no "less secure" tier.

## Self-host quickstart

```bash
docker-compose up --build
# server listens on http://localhost:8080
curl http://localhost:8080/health
# {"status":"ok","version":"0.1.0"}
```

The SQLite database is persisted in the `omniterm_data` Docker volume at
`/data/omniterm.db`.

To run without Docker:

```bash
go build ./cmd/server
./server -addr :8080 -db omniterm.db
```

## API

| Method | Path             | Body                                | Success                          |
|--------|------------------|-------------------------------------|----------------------------------|
| GET    | `/health`        | —                                   | `{"status":"ok","version":"…"}`  |
| POST   | `/auth/register` | `{"email":"…","auth_key":"…"}`      | `{"session_token":"…"}`          |
| POST   | `/auth/login`    | `{"email":"…","auth_key":"…"}`      | `{"session_token":"…"}`          |

Errors are returned as `{"error":"message"}` with an appropriate status
(`400` bad request, `401` unauthorized, `409` duplicate email, `500` internal).
Request bodies are capped at 64 KB.

## Configuration

| Flag        | Default        | Description                                              |
|-------------|----------------|----------------------------------------------------------|
| `-addr`     | `:8080`        | HTTP listen address.                                     |
| `-db`       | `omniterm.db`  | SQLite file path, or a `postgres://` DSN (not yet wired).|
| `-version`  | `false`        | Print the version and exit.                              |

Session tokens are valid for 30 days.

## Storage backends

- **SQLite** (`-db <path>`): fully working, for individuals and small
  self-host installs.
- **Postgres** (`-db postgres://…`): planned for production/managed
  deployments. Currently stubbed — `Open` errors loudly rather than starting
  with an empty store.

## Licensing

The server is licensed under **AGPLv3**. Running a modified version as a
network service obliges you to publish your changes. (The desktop client is
licensed separately; see the repository root.)
