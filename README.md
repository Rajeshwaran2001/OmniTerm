# OmniTerm

> Termius-class UX and RDM-style breadth — open source, local-first, and zero-knowledge whether you self-host or use our cloud.

## What it is

OmniTerm is a local-first, open-source remote-access workbench for sysadmins, DevOps engineers, and homelabbers: one native desktop app for SSH, SFTP, RDP, and network tooling. The desktop app is fully functional **offline** and free forever — no account, no server required, ever. An **optional** zero-knowledge sync server (self-hosted or managed) stores only ciphertext and never sees your secrets; the client never depends on it to function.

## Status

Active development toward v1.0. Security hardening (Phases 1–6) and team vaults/RBAC/audit (Phase 7) are complete. See **Security status** below.

## Features today

- **SSH:** full interactive PTY shell, multi-session tabs, window resize, font/theme customisation, broadcast-to-all-tabs.
- **SFTP:** full file browser (upload/download/delete/rename/mkdir) with per-transfer progress queue.
- **SSH key auth:** Ed25519/ECDSA/RSA key generation and import; SSH agent support; jump hosts; port forwarding (local + SOCKS5).
- **RDP & VNC:** cross-platform launch (Windows `mstsc`, Linux `xfreerdp`, macOS).
- **Live telemetry:** multi-host dashboard with per-session CPU/mem/disk sparklines and configurable alert thresholds.
- **Network tools:** subnet scanner and port-range scanner.
- **Encrypted local vault:** AES-256-GCM with Argon2id KDF, OS-keychain biometric unlock, auto-lock.
- **Zero-knowledge sync:** optional self-hosted or managed server (`docker-compose up`); encrypted vault items pushed/pulled over HTTPS; server stores only ciphertext.
- **Team vaults & RBAC:** teams with owner/admin/member/read-only roles; per-member content-key wrapping (X25519/NaCl box, client-side only); metadata-only audit log. Web admin UI deferred to Phase 8.
- **Themed UI:** light/dark themes, configurable accent, command palette (⌘K), IBM Plex Sans + JetBrains Mono.

## Security status

Honest by design (see [docs/PROJECT-PLAN.md §5](docs/PROJECT-PLAN.md) and [SECURITY.md](SECURITY.md)).

| Capability | Status | Notes |
|---|---|---|
| Encrypted-at-rest vault (AES-256-GCM) | ✅ | Fresh random nonce per write; versioned format. |
| Strong KDF (Argon2id) | ✅ | time=3, mem=64 MiB, threads=4; per-vault random salt. |
| Host-key verification (TOFU) | ✅ | `~/.omniterm_known_hosts`; mismatch is a hard reject. |
| SSH key auth + agent forwarding | ✅ | Ed25519/ECDSA/RSA; no plaintext key on bastion. |
| Key zeroed on lock | ✅ | Master key cleared from memory on vault lock. |
| OS-keychain biometric unlock | ✅ | Touch ID / Windows Hello / libsecret via NaCl-wrapped key. |
| Zero-knowledge sync server | ✅ | Auth-key/enc-key split (§6.2); server stores only ciphertext; timing-oracle fix shipped. |
| Team vaults / RBAC | ✅ | owner/admin/member/read-only; per-member content-key wrapping client-side. |
| Metadata audit log | ✅ | auth, vault access, membership changes; team-scoped; no session content. |
| Team vault key rotation | 🔲 | Version bumping and staleness detection shipped; full re-wrap on revocation is Phase 8. |
| Web admin UI | 🔲 | Phase 8 — deferred. |
| Hardware key (FIDO2/YubiKey) | 🔲 | Phase 5 stretch — planned. |

## Tech stack

Wails v2 (Go) + React 18 + TypeScript + Vite. Terminal via xterm.js; icons via lucide-react.

## Building from source

Building from source is currently the only way to run OmniTerm — there are no published release artifacts yet.

**Prerequisites**

- Go 1.20+ (`go version`)
- Node.js 18+ and npm (`node -v`, `npm -v`)
- Wails CLI: `go install github.com/wailsapp/wails/v2/cmd/wails@latest` (`wails version`)

**Clone**

```bash
git clone https://github.com/<your-org>/OmniTerm.git
cd OmniTerm
```

**Run / build the app**

```bash
wails dev     # hot-reloading dev mode (Go backend + React frontend)
wails build   # native executable in build/bin
```

**Frontend-only development**

```bash
cd frontend
npm install
npm run build      # tsc + vite build
npm run storybook  # component workbench
npm test           # vitest
```

## Documentation

- [docs/PROJECT-PLAN.md](docs/PROJECT-PLAN.md) — roadmap, architecture, and security model.
- [docs/UI-PLAN.md](docs/UI-PLAN.md) — design system and UI roadmap.
- [CONTRIBUTING.md](CONTRIBUTING.md) — how to build, the architecture, and coding standards.
- [SECURITY.md](SECURITY.md) — threat model and vulnerability disclosure.
- [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) — community expectations.
- [LICENSE](LICENSE) — Apache-2.0.

## License

The desktop client is licensed under **Apache-2.0** (see [LICENSE](LICENSE)). The optional sync server (`server/`) is released under **AGPLv3** (see [docs/PROJECT-PLAN.md §9](docs/PROJECT-PLAN.md)).
