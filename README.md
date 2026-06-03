# OmniTerm

> Termius-class UX and RDM-style breadth — open source, local-first, and zero-knowledge whether you self-host or use our cloud.

## What it is

OmniTerm is a local-first, open-source remote-access workbench for sysadmins, DevOps engineers, and homelabbers: one native desktop app for SSH, SFTP, RDP, and network tooling. The desktop app is fully functional **offline** and free forever — no account, no server required, ever. An **optional** zero-knowledge sync/team server (self-hosted or managed) is planned as an additive layer; it will store only ciphertext (never plaintext secrets), and the client will never depend on it to function.

## Status

Working prototype being hardened toward a credible open-source release. The core (vault, SSH PTY, SFTP, RDP launch, scanners, themed UI) runs today, but several security-critical pieces are not yet in place — see **Security status** below. Do not yet trust OmniTerm with high-value secrets.

## Features today

- **SSH:** full interactive PTY shell (`xterm-256color`), live streaming, window resize, multi-session.
- **SFTP:** directory listing / file browser inside an SSH connection.
- **Live telemetry:** background session polls CPU/memory/disk/uptime every 2s into a system-monitor bar.
- **RDP:** generates a `.rdp` file and launches `mstsc` with injected credentials (**Windows only**).
- **Connection profiles:** SSH & RDP with name, host, port, user, password, folder, tags, and macros (macros are in the data model but not yet wired).
- **Network tools:** subnet scanner (`.1`–`.254`) and port-range scanner.
- **Encrypted local vault:** AES-256-GCM, master-password unlock, key held in memory and zeroed on lock.
- **Themed UI:** sidebar + tabbed main panel, light/dark theme via CSS variables, glassmorphism, configurable accent, tabbed terminals.

## Security status

Honest by design (see [docs/PROJECT-PLAN.md §9](docs/PROJECT-PLAN.md)). The red items below block any "secure" claim until Phase 1 lands.

| Capability | Status | Notes |
|---|---|---|
| Encrypted-at-rest vault (AES-256-GCM) | ✅ | Fresh nonce per write. |
| Key zeroed on lock | ✅ | Master key cleared from memory when the vault locks. |
| Strong KDF (Argon2id) | ❌ | Currently `sha256` of the password — no salt, no work factor. Pre-1.0; **do not rely on it**: a leaked vault file is trivially brute-forceable. |
| Host-key verification | ❌ | Currently `InsecureIgnoreHostKey` — SSH is **MITM-exposed**. |
| SSH key auth | ❌ | Password-only; no keys, agent, or jump hosts. |

These three red items are the Phase 1 gaps. Until they ship, the "secure" claim is not earned — and we say so on purpose.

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

The desktop client is licensed under **Apache-2.0** (see [LICENSE](LICENSE)). The future optional sync server is planned to be released under **AGPLv3** (see [docs/PROJECT-PLAN.md §9](docs/PROJECT-PLAN.md)).
