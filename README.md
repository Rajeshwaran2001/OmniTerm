# OmniTerm

> A local-first, open-source remote-access workbench for SSH, SFTP, RDP, and network tooling — with an optional zero-knowledge sync server that never sees your secrets.

<!-- Screenshot / GIF coming soon — run `wails dev` to see it live. -->

## What it does

OmniTerm is one native desktop app for SSH, SFTP, RDP/VNC, and network tools, backed by an encrypted local vault. It runs fully offline and free forever — no account, no server required. An optional self-hosted sync server stores only ciphertext, so you can share connections across devices and teams without trusting the server with your credentials.

## Features

**Working today**

- **SSH** — interactive PTY shell, multi-session tabs, window resize, broadcast-to-all-tabs, terminal themes (.itermcolors / base16) and live font/color tuning.
- **SFTP** — full file browser (upload/download/delete/rename/mkdir) with a per-transfer progress queue.
- **SSH key auth** — Ed25519/ECDSA/RSA generation and import, SSH agent forwarding, jump hosts, and port forwarding (local + SOCKS5).
- **RDP & VNC** — cross-platform launch (Windows `mstsc`, Linux `xfreerdp`, macOS).
- **Live telemetry** — multi-host dashboard with per-session CPU/mem/disk sparklines and configurable alert thresholds.
- **Network tools** — subnet scanner and port-range scanner.
- **Encrypted local vault** — AES-256-GCM with Argon2id KDF, auto-lock, and OS-keychain biometric unlock (Touch ID / Windows Hello / libsecret).
- **Zero-knowledge sync** — optional self-hosted server; vault items pushed/pulled over HTTPS as ciphertext only.
- **Team vaults & RBAC** — owner/admin/member/read-only roles, per-member content-key wrapping (X25519/NaCl box, client-side), and a metadata-only audit log.
- **Command palette** (⌘K / Ctrl+K), light/dark themes, configurable accent.

**Deferred (not yet shipped)**

- FIDO2 / YubiKey hardware-key unlock — biometric unlock works today; hardware keys are planned.
- Full team-vault key rotation on member removal — revocation stops future key distribution; full re-wrap to remaining members is in progress (see [SECURITY.md](SECURITY.md)).
- Web admin UI for team management — planned for v1.1; teams are managed from the desktop client for now.
- Postgres backend for the sync server — SQLite ships today; the Postgres store is a stub.
- Published binaries — build from source for now (see below).

## Install

There are no published binaries yet — build from source.

**Prerequisites**

- Go 1.20+ (`go version`)
- Node.js 18+ and npm (`node -v`)
- Wails CLI — `go install github.com/wailsapp/wails/v2/cmd/wails@latest` (`wails version`)

**Build & run**

```bash
git clone https://github.com/<your-org>/OmniTerm.git
cd OmniTerm
wails dev     # hot-reloading dev mode
wails build   # native executable in build/bin
```

Frontend-only development:

```bash
cd frontend
npm install
npm test           # vitest
npm run storybook  # component workbench
```

## Quick-start: sync server (self-host)

The sync server is optional. To run it locally:

```bash
cd server
docker-compose up
```

This serves on `http://localhost:8080` with a SQLite database in a Docker volume. For any non-local deployment, **put it behind a TLS reverse proxy** — the client refuses non-HTTPS endpoints except on loopback.

## Security model

The vault is encrypted with AES-256-GCM, keyed by an Argon2id KDF (time=3, mem=64 MiB) with a per-vault random salt; the master key is zeroed from memory on lock. Sync is zero-knowledge: the password is split into two independent, domain-separated Argon2id derivations — an **auth key** (sent to the server, re-hashed server-side) and an **encryption key** (never leaves the device) — so the server stores only ciphertext and cannot decrypt anything it holds. Team vaults use a random content key wrapped to each member's X25519 public key via NaCl box, client-side; the server only ever sees the opaque wrapped blob. See [SECURITY.md](SECURITY.md) for the full threat model and the honest list of known weak spots.

## Roadmap

Architecture, security model, and the phased roadmap live in [docs/PROJECT-PLAN.md](docs/PROJECT-PLAN.md).

## Contributing

Contributions are welcome — see [CONTRIBUTING.md](CONTRIBUTING.md) for the build setup, architecture, and coding standards.

## License

The desktop client (this repository root) is licensed under **Apache-2.0** (see [LICENSE](LICENSE)). The optional sync server in `server/` is released under **AGPLv3**.
