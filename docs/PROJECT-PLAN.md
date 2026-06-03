# OmniTerm

**A local-first, open-source remote-access workbench for sysadmins, DevOps, and homelabbers.**
One fast native app for SSH, SFTP, RDP, and network tooling. The desktop app is fully functional offline and free forever; an **optional** sync/team server can be self-hosted (open source) or used as a managed subscription service — and is always end-to-end encrypted, so even the server never sees your secrets.

> Status: working prototype (Wails v2 + Go backend, React 18 + TS + Vite frontend). This document is the competitive analysis, gap assessment, and the roadmap to take it from prototype to a credible open-source release.

---

## Table of contents

1. Why this exists (positioning)
2. Competitive analysis: Remote Desktop Manager vs Termius
3. Where OmniTerm stands today
4. Gap analysis
5. Security model & threat model (the part that earns trust)
6. The open-core architecture (server, sync, RBAC, audit, monetization)
7. Development roadmap (phased, prioritized)
8. Concrete technical guidance for the existing stack
9. Open-source project setup & licensing for monetization
10. Differentiation & long-term vision
11. Appendix: feature parity matrix

---

## 1. Why this exists (positioning)

The remote-access tool market splits into two camps:

- **Heavyweight enterprise managers** (Remote Desktop Manager / Devolutions) — enormously capable, many protocols, team vaults, audit, RBAC. But complex, Windows-leaning for full features, and oriented around paid team/enterprise tiers and server-side infrastructure.
- **Modern cloud SSH clients** (Termius) — beautiful UX, cross-platform, great sync and collaboration. But the good parts live behind a subscription, your vault syncs through their cloud, and it's closed source.

OmniTerm sits between them with an **open-core, local-first** model that neither offers:

- The **desktop app** is open source, free forever, and fully functional **offline** — a single power user never needs an account or a server.
- An **optional server** adds sync, team vaults, RBAC, and audit. It is **end-to-end encrypted (zero-knowledge)** — it stores only encrypted blobs and never sees plaintext secrets.
- That server can be **self-hosted** (open source, free) *or* used as a **managed subscription service** for people who don't want to run infrastructure. Same code, two deployment options.

So the trust story is: you can verify the client is honest because the source is public, you can avoid the cloud entirely if you want, and even if you use the managed cloud, the math (not a privacy policy) guarantees the operator can't read your vault. That is a combination neither RDM nor Termius can claim.

**Target users:** sysadmins, DevOps engineers, and homelabbers who today juggle PuTTY + WinSCP + mstsc + a notes file of credentials, and want one fast native tool they control end to end — plus small teams who want shared vaults and audit without enterprise pricing or handing plaintext to a vendor.

**The one-line pitch:** *"Termius-class UX and RDM-style breadth — open source, local-first, and zero-knowledge whether you self-host or use our cloud."*

---

## 2. Competitive analysis: Remote Desktop Manager vs Termius

These two are not the same category, which is the first thing to understand. Termius is fundamentally an **SSH/terminal client**; Remote Desktop Manager (RDM) is a **broad multi-protocol connection manager**. OmniTerm aims to straddle both — terminal-first like Termius, multi-protocol like RDM — while being local and open.

### 2.1 Remote Desktop Manager (Devolutions)

**Features**
- Launches 50+ protocols from one console: RDP, SSH, VNC, Citrix, VMware, Telnet, FTP/FTPS/SFTP, web/HTTP(S), plus integrated VPN management (Cisco, SonicWall, IPSec, etc.).
- Centralized encrypted vault for credentials, plus integration with external password managers (KeePass, LastPass, Bitwarden, 1Password, Keeper, Secret Server, and more).
- **Credential injection / brokering**: when sessions are shared, credentials are brokered to the user and never exposed in plaintext to the endpoint — strong insider-threat control.
- Team features via Devolutions Server / Hub: role-based access control, per-vault permissions, public/private vault visibility with access requests, audit/activity logging, SSO via Entra ID / Okta, offline cache of server data.
- Vault dashboard surfacing certificate status, SSH key inventory, and password age for compliance.
- Cross-platform desktop (Windows, macOS, Linux) plus iOS/Android, though **Windows is the most full-featured**.

**Security**
- US federal-government-approved encryption for stored secrets; secrets can be hidden from users entirely (never reach endpoints).
- HTTPS/TLS enforced for client↔server; legacy security deprecated.
- RDP certificate-warning enforcement; AES (not ZipCrypto) for archives; minimum-client-version enforcement.

**UI/UX**
- Powerful but dense — closer to an enterprise admin console than a sleek app. Excellent organization for large fleets and many protocols, but a steeper learning curve and a heavier visual footprint.

**Reception & licensing**
- Very well-liked: roughly 4.6–4.7/5 across G2 and Capterra over hundreds of reviews, with overwhelmingly positive sentiment.
- Free edition for individuals; paid Team/Enterprise tiers; closed source; the powerful collaboration features assume Devolutions Server/Hub infrastructure.

### 2.2 Termius

**Features**
- SSH / SFTP / Mosh / Telnet client with tabbed, multi-session terminals, split view, and command broadcast across sessions (Workspaces).
- **Keychain**: central store for usernames, passwords, SSH keys, certificates, and Identities, referenced by hosts/groups without duplication.
- Snippets (saved commands/scripts, run with one click; newer AI-powered autocomplete), port forwarding, jump hosts, known-hosts management.
- End-to-end encrypted vaults with cloud sync across desktop and mobile; team vaults with granular access; real-time multiplayer terminal sessions and team session logs for handover/audit.
- "SSH ID" — passkeys for SSH, combining device-bound keys with sync.
- Cross-platform native: Windows, macOS, Linux, iOS, Android.

**Security**
- End-to-end encryption; private keys encrypted with the user's master password on-device before sync — Termius staff cannot read them.
- Biometric unlock (Touch ID / Face ID / Windows Hello / Android biometrics), FIDO2 hardware keys, MFA/TOTP, agent forwarding (so private keys needn't land on bastion hosts).
- SOC 2 Type II compliance; post-quantum cryptography work underway.

**UI/UX**
- The standout. Consistently praised as clean, modern, dark-mode-friendly, and easy to navigate; G2 ease-of-use around 9.4. Strong mobile apps. Generally regarded as the best-looking SSH client.

**Reception & licensing**
- Excellent: roughly 4.7–4.8/5 across G2 (≈245 reviews) and Capterra. Common gripes: occasionally slow large SFTP transfers, limited terminal-theme customization, and key features gated behind paid tiers.
- Freemium; Pro ≈ $10/mo, Team ≈ $20/seat/mo, Business ≈ $30/seat/mo; closed source; vault sync runs through Termius cloud.

### 2.3 What OmniTerm should take from each

| Borrow from Termius | Borrow from RDM | Deliberately differ |
|---|---|---|
| Clean modern terminal-first UX | Multi-protocol breadth (RDP + SSH + more) | Open source core, free forever |
| Keychain/Identities model (reference creds, don't duplicate) | Credential brokering mindset (don't leak plaintext) | Local-first: works fully offline, no account required |
| Snippets, port forwarding, jump hosts, agent forwarding | Folders/tags, vault dashboard, audit log | Zero-knowledge sync (server can't read your vault) |
| Biometric / hardware-key unlock, cloud sync, team vaults | RBAC, audit trail, team sharing | Self-host *or* managed — same code, your choice |

---

## 3. Where OmniTerm stands today

**Stack (built):**
- Backend: Go + Wails v2 (Go structs bound to a webview; events stream back via `runtime.EventsEmit`).
- Frontend: React 18 + TypeScript + Vite; terminal via xterm.js (`@xterm/xterm` + fit + webgl addons); icons via `lucide-react`.
- Storage: single encrypted JSON file at `~/.omniterm-vault.json`.
- Packaging: `wails build` → native executable (currently Windows-focused; RDP via `mstsc`/`cmdkey`).

**Working today:**
- Vault: AES-256-GCM, master-password unlock modal, key held in memory and zeroed on lock.
- SSH: full interactive PTY shell (`xterm-256color`), live streaming, window resize, multi-session.
- SFTP: directory listing / file browser inside an SSH connection.
- Live telemetry: background SSH session polls CPU/memory/disk/uptime every 2s into a system-monitor bar.
- RDP: generates a `.rdp` file and launches `mstsc` with injected credentials (Windows only).
- Connection profiles: SSH & RDP with name, host, port, user, password, folder, tags, macros (macros in the data model but not yet wired).
- Network tools: subnet scanner (`.1–.254`) and port-range scanner.
- UI: sidebar + tabbed main panel, light/dark theme via CSS variables, glassmorphism, configurable accent, tabbed terminals.

**Architecture constraints to respect:**
- Each Go "manager" (`SshManager`, `RdpManager`, `Database`, `Vault`, `NetworkScanner`) is bound to Wails and gets a `ctx` on startup; the frontend calls them through generated `wailsjs/go/main/*` bindings.
- Sessions are keyed by a timestamp `connectionID` in a mutex-guarded map.
- No external DB or server is **required** — the desktop app is fully local and offline by default. **This stays true forever: the client must never depend on the server to function.** The optional sync/team server (see §6) is an additive, opt-in layer, not a dependency.

---

## 4. Gap analysis

Against the two competitors, the honest picture:

**Already competitive:** terminal-first UX, multi-session SSH, integrated SFTP browser, native single-binary packaging, the local-first model, and live telemetry (which neither competitor foregrounds in the same way).

**Critical gaps (security — these block any "secure" claim):**
1. **KDF is `sha256(password)`** — no salt, no work factor. A leaked vault file is trivially brute-forceable. This is the single most important thing to fix before promoting the project.
2. **`InsecureIgnoreHostKey()`** — no host-key verification means SSH is open to MITM. Unacceptable for a tool that markets security.
3. **Password-only auth** — no SSH key auth, no agent, no jump hosts. Both competitors treat key-based auth as table stakes.

**Feature gaps vs the field:**
4. RDP is Windows-only (no FreeRDP path for Linux/macOS).
5. Macros/snippets defined but not wired.
6. No port forwarding / tunneling.
7. No biometric or hardware-key unlock.
8. No SSH key generation/management (a "Keychain").
9. No sync, no team/RBAC, no audit — and no server to provide them. These are now **in scope** (§6) as the optional open-core layer and the basis of the future managed service.

**Project-health gaps:**
10. No tests, no CI, no release pipeline, no license/contribution docs — required before "open source" means anything to contributors.

The roadmap below is ordered to close these in the order that matters: **security first, then auth/feature parity, then cross-platform, then polish and differentiation.**

---

## 5. Security model & threat model (the part that earns trust)

For a credential-storing tool, the security model *is* the product. Write this down publicly; it becomes a trust asset and a contributor guide.

**Assets to protect:** the vault file at rest (passwords, keys, host configs), secrets in memory during a session, and the integrity of SSH connections (no MITM).

**Threats in scope (local app):**
- Attacker who obtains the vault file (stolen laptop, backup, sync folder) → must not be able to brute-force it cheaply. *Mitigation: Argon2id with strong parameters + per-vault random salt.*
- Network attacker on the path to a server → must not be able to MITM SSH. *Mitigation: real host-key verification against a `known_hosts` store with explicit TOFU (trust-on-first-use) prompts.*
- Malware reading process memory → minimize plaintext-secret lifetime; zero buffers on lock; never log secrets.
- Curious local user → vault locked by default; auto-lock on idle; optional OS-keychain/biometric gate.

**Threats in scope (optional server / managed service) — the rule that makes monetization trustworthy:**
- A compromised or malicious server operator (including *us*, if running the managed service) → must **not** be able to read any user's vault. *Mitigation: zero-knowledge architecture — the server only ever stores ciphertext; all encryption/decryption happens client-side; the master secret never leaves the device.*
- A revoked team member who kept old data → must lose future access. *Mitigation: per-vault content keys, re-wrapped/rotated on membership change.*
- Server tampering with shared data → *Mitigation: authenticated encryption + signed entries so clients detect modification.*
- Account-takeover at the server (stolen session token) → exposes *metadata and the ability to receive future encrypted blobs*, not plaintext secrets, since the attacker still lacks the user's decryption key.

**RBAC and audit are now in scope** (previously deferred). With zero-knowledge E2E, they work in two layers: the **server enforces visibility** (who is allowed to receive which encrypted vault and its wrapped key, and logs access/sharing events for audit), while **cryptography enforces actual access** (you cannot decrypt a vault whose content key was never wrapped to your public key). Audit therefore covers *metadata* — logins, connection launches, vault access, sharing/permission changes — not session keystroke content, unless a team opts into client-side session logging that is uploaded encrypted (the Termius "team session logs" model).

**Explicitly out of scope (state honestly in the README):** a compromised OS / kernel-level keylogger on the client; and content-level inspection of sessions by the server operator (by design, it cannot).

**Crypto baseline to commit to:**
- KDF: **Argon2id** (e.g. memory ≥ 64 MiB, iterations ≥ 3, parallelism 1–4; tune to ~0.5–1s on target hardware) with a 16-byte random salt stored alongside the ciphertext.
- Encryption: keep **AES-256-GCM** (good) — derive the GCM key from the Argon2id output; fresh random nonce per write; store salt + nonce + ciphertext + version header in the file.
- Versioned vault format so you can migrate KDFs later without breaking old files.
- **For sharing/sync (Phase 6+):** give each user an asymmetric keypair (e.g. X25519 / Ed25519). Each vault has a random symmetric *content key*; that content key is wrapped (encrypted) to each member's public key. The server stores wrapped keys + ciphertext only. This is the proven Bitwarden/Termius model and is what makes "managed but zero-knowledge" honest.

---

## 6. The open-core architecture (server, sync, RBAC, audit, monetization)

This is the new layer. The desktop client stays the free, open-source, offline core. On top of it sits an **optional server** that provides sync, team vaults, RBAC, and audit — deployable two ways from one codebase:

1. **Self-hosted** — open source, free, run it on your own box (a single Go binary + a database). Aimed at homelabbers, privacy-focused users, and companies that won't put credentials in someone else's cloud.
2. **Managed (OmniTerm Cloud)** — the same server, hosted by you, sold on subscription. Aimed at people who want the features without running infrastructure.

This is the well-trodden **open-core** pattern (GitLab, Sentry, PostHog, Bitwarden/Vaultwarden). It lets the project stay genuinely open while funding development through the managed service and paid features.

### 6.1 Components

- **Client (existing app):** still works 100% offline. Gains an optional "Account" / "Connect to server" mode. All crypto stays client-side.
- **Sync server:** a stateless-ish Go service exposing a sync API. Stores **only ciphertext**: encrypted vault items, wrapped content keys, and metadata needed for routing/permissions. Backed by Postgres (or SQLite for small self-host installs).
- **Identity/account layer:** email + password (password used to derive an auth credential *separate* from the encryption key — never send the encryption key to the server), session tokens, optional TOTP/MFA, and SSO/SAML as a paid tier.
- **Web admin (later):** a thin web UI for team/vault administration and viewing audit logs.

### 6.2 How sync stays zero-knowledge

- The user's master password derives **two** values via Argon2id with domain separation: an **encryption key** (never leaves the device) and an **auth key** (sent to the server to prove identity). The server stores only a salted hash of the auth key. This is the standard split that lets the server authenticate you without being able to decrypt you.
- Vault items are encrypted client-side before upload. Sync is just "push/pull encrypted blobs + resolve conflicts." Conflict resolution can stay simple (last-write-wins per item with vector clocks or updated-at timestamps) for v1.
- Self-host and managed run identical crypto — there is no "less secure" tier.

### 6.3 Team vaults, RBAC, and revocation

- Each **team vault** has a random symmetric **content key**. Members get that content key **wrapped to their individual public key**; the server never holds it unwrapped.
- **RBAC** is enforced server-side on *visibility and actions* (owner / admin / member / read-only; who can add entries, share, or manage members), and cryptographically on *decryptability* (you only hold wrapped keys for vaults you're in).
- **Revocation:** when a member is removed, rotate the vault's content key and re-wrap it to the remaining members. The removed member's cached data becomes stale and they can't decrypt anything new. Document this honestly: anything they already exfiltrated is, of course, already gone — rotate the underlying server/SSH credentials too.

### 6.4 Audit

- Server logs metadata events: sign-in, device added, vault accessed, entry created/edited/shared, permission changed, connection launched (host + user + timestamp, not session content).
- Optional **encrypted session logs** (Termius-style) for teams that want them: the client records the session transcript, encrypts it to the vault content key, and uploads it. The server stores ciphertext; only authorized members can replay it.
- Export to SIEM (syslog/JSON) as a paid/enterprise feature.

### 6.5 Free vs paid split (freemium)

Anchor principle: **the local app and self-hosting are never crippled.** You monetize *managed convenience* and *team/enterprise scale*, not basic security. Suggested split:

| Tier | Who | What they get |
|---|---|---|
| **Free (local & self-host)** | Individuals, homelabbers | Full desktop app, all protocols, local vault, self-hosted sync server, basic personal cloud sync (e.g. up to N devices), community support |
| **Pro (managed)** | Power users | Hosted sync across unlimited devices, encrypted backups, biometric/hardware-key unlock convenience features, priority email support |
| **Team (managed)** | Small teams | Everything in Pro + team vaults, RBAC, sharing, audit log, real-time multiplayer sessions |
| **Business / Enterprise (managed or licensed)** | Companies | SSO/SAML, SCIM provisioning, advanced/long-retention audit + SIEM export, fine-grained policies, SLA, support |

Pricing reference points from the market: Termius runs roughly Pro $10/mo, Team $20/seat, Business $30/seat; price under or around that and lean on "open source + self-host option + zero-knowledge" as the wedge.

### 6.6 Licensing implication (critical — decide early)

Permissive licenses (MIT/Apache) let anyone — including a cloud competitor — take your server and sell a rival managed service. If you intend to monetize the managed offering, the common defensive choices are:

- **AGPLv3 for the server** — network copyleft forces anyone who runs a modified server as a service to publish their changes. Keeps it open-source-certified while deterring closed SaaS rivals. (You, as copyright holder, can still sell commercial licenses to companies that don't want AGPL obligations — "open core + dual license.")
- **Open-core split** — core server under Apache/AGPL; enterprise features (SSO/SAML, SCIM, advanced audit) in a separate module under a commercial or source-available license (e.g. BSL/Elastic-style). This is the GitLab/Sentry model.

Recommended starting point: **client = Apache-2.0** (maximize adoption and contribution), **server = AGPLv3** (protect the managed business), with a CLA so you retain the right to dual-license and offer enterprise terms. See §9 for the full licensing discussion.

---

## 7. Development roadmap (phased, prioritized)

Each phase is shippable on its own. Do them in order — earlier phases unblock the credibility needed to attract contributors for later ones.

### Phase 0 — Make it a real project (1–2 weekends)
- Add `LICENSE` (see §8 for the choice), `README.md`, `CONTRIBUTING.md`, `SECURITY.md`, `CODE_OF_CONDUCT.md`.
- Set up GitHub repo, issues, and a basic GitHub Actions CI that at minimum runs `go vet`, `go build`, and `npm run build`.
- Document the architecture (the manager/binding model) so contributors can orient quickly.

### Phase 1 — Security hardening (do this before any "it's secure" marketing)
- **Replace the KDF**: swap `sha256(password)` for Argon2id + random salt. Write a one-time migration that re-encrypts existing vaults on next unlock and bumps the format version.
- **Host-key verification**: replace `InsecureIgnoreHostKey()` with a `knownhosts`-backed callback. On first connect, prompt the user (TOFU) with the fingerprint; persist accepted keys; warn loudly on mismatch.
- **Auto-lock & memory hygiene**: idle auto-lock, zero key material on lock (you already do this — extend it consistently), ensure secrets are never written to logs.
- Deliverable: a vault and SSH layer you can defend in a SECURITY.md.

### Phase 2 — Authentication & terminal parity
- **SSH key authentication**: load private keys (PEM/OpenSSH), passphrase-protected; support RSA, ECDSA, Ed25519.
- **A real Keychain** (Termius-style): generate/import/store keys and identities once, reference them from many profiles instead of duplicating credentials. Reuse your existing vault as the backing store.
- **SSH agent support**: integrate with the OS agent (and/or `agent forwarding`) so keys needn't be copied to bastions.
- **Jump hosts / ProxyJump**: chain through a bastion to reach private hosts.
- **Wire up snippets/macros**: the data model exists — connect it to a "run on connect" and a one-click snippet runner in the terminal toolbar.
- **Port forwarding / tunneling**: local, remote, and dynamic (SOCKS) forwards, with a small management UI.
- **Lay the E2E groundwork**: generate a per-user X25519/Ed25519 keypair on first run and the Argon2id encryption-key/auth-key split (see §6.2). You don't need a server yet, but baking the keypair and key-wrapping primitives in now means sync/sharing in Phase 6 is additive rather than a rewrite.

### Phase 3 — Cross-platform breadth
- **Cross-platform RDP**: replace the Windows-only `mstsc` path with an embedded **FreeRDP** integration (or shell out to `xfreerdp`/`wlfreerdp` on Linux, and Microsoft Remote Desktop on macOS as an interim). Abstract `RdpManager` behind an interface so the platform backend is swappable.
- **Build matrix**: `wails build` for Windows, macOS (universal), and Linux; produce signed/notarized artifacts where possible. Publish AppImage/deb/rpm for Linux like Termius does.
- **VNC** (stretch): a second cross-platform graphical protocol broadens the "RDM-like" story.

### Phase 4 — Quality & release engineering
- **Tests**: unit tests for the vault (KDF round-trips, migration, tamper detection), the SSH known-hosts logic, and the network scanners. Aim for meaningful coverage on the security-critical paths first.
- **CI matrix**: build + test on all three OSes; run `gosec`/`govulncheck` for Go and `npm audit` for the frontend.
- **Releases**: tagged GitHub Releases with per-platform binaries, checksums, and ideally reproducible builds. Auto-update is optional and should be opt-in (respect the offline ethos).

### Phase 5 — Differentiation & delight
- **Biometric / OS-keychain unlock**: Windows Hello, Touch ID, libsecret — gate the vault without a cloud account.
- **Hardware keys (FIDO2/YubiKey)** for unlock or SSH auth.
- **Telemetry dashboard**: build on your existing 2s poller — multi-host overview, sparklines, alerts. This is a genuine differentiator neither competitor emphasizes.
- **Themes & terminal customization** (an area where users wish Termius did more).

### Phase 6 — Sync server (open-core foundation)
- Build the **OmniTerm Server**: a Go service with a sync API that stores only ciphertext (encrypted items + wrapped keys + metadata), backed by Postgres (SQLite option for small self-host installs).
- **Account layer**: email/password with the encryption-key/auth-key split from §6.2, session tokens, optional TOTP.
- **Client "Connect to server" mode**: opt-in; push/pull encrypted vault items; simple conflict resolution (per-item last-write-wins with updated-at). The client must still work fully offline if the server is unreachable.
- **Ship the self-host story first**: a `docker-compose up` that gets someone running in minutes. Self-hosters are your earliest, most motivated adopters and your best testers for the managed service.
- Interim "no-server" sync (encrypted file over the user's own Git/WebDAV/Syncthing) is a fine **Phase 5 stopgap** for people who want sync before the server exists.

### Phase 7 — Team vaults, RBAC & audit
- **Team vaults** with content keys wrapped per member (§6.3); invite/accept flow exchanging public keys.
- **RBAC**: owner/admin/member/read-only roles enforced server-side; decryptability enforced by key-wrapping.
- **Revocation with key rotation** on member removal.
- **Audit log**: metadata events (sign-in, vault access, sharing/permission changes, connection launches); optional encrypted session logs.
- **Thin web admin** for managing members, vaults, and viewing audit.

### Phase 8 — Managed service & monetization
- Stand up **OmniTerm Cloud** (the same server, hosted by you) with billing (e.g. Stripe), tiered plans (§6.5), and account/subscription management.
- **Enterprise features** as the paid/licensed layer: SSO/SAML, SCIM, long-retention audit + SIEM export, policy controls, SLA.
- Keep the free local app and self-hosted server fully capable — monetize managed convenience and team scale, never basic security.

---

## 8. Concrete technical guidance for the existing stack

Tied to your Go + Wails + React architecture and the manager/binding model.

**Go libraries (all pure-Go, no CGo where possible — keeps `wails build` simple):**
- `golang.org/x/crypto/ssh` — you're likely already on this for SSH; it provides `HostKeyCallback`, key parsing, and agent client.
- `golang.org/x/crypto/ssh/knownhosts` — drop-in `known_hosts` verification to replace `InsecureIgnoreHostKey()`.
- `golang.org/x/crypto/ssh/agent` — talk to the OS SSH agent / implement forwarding.
- `golang.org/x/crypto/argon2` — `argon2.IDKey(...)` for the new KDF.
- `github.com/pkg/sftp` — robust SFTP for upload/download/rename beyond the current listing-only browser.
- FreeRDP via `xfreerdp` subprocess initially; longer term evaluate Go RDP bindings or an embedded client. Keep `RdpManager` behind an interface: `type RdpBackend interface { Launch(profile, creds) error }` with `windowsMSTSC`, `freerdp` implementations selected at runtime.

**Respect the binding model (client):**
- Keep new *client* capabilities as methods on the existing managers (or a new `KeyManager` / `TunnelManager` / `SyncManager`) so they're auto-bound to the frontend via `wailsjs/go/main/*`. The client gains a `SyncManager` that talks to the optional server over HTTPS — but the client must never *require* it.
- Continue keying sessions by `connectionID` in the mutex-guarded map; for tunnels and forwards, store them in a parallel map with the same locking discipline.
- Use `runtime.EventsEmit` for streaming (you already do for terminal output and telemetry) — reuse it for transfer progress, tunnel state, host-key prompts, and sync status.

**Vault format (versioned):**
```
[ magic "OMNV" | version u8 | salt[16] | nonce[12] | AES-256-GCM(ciphertext) ]
```
Bump `version` when the KDF changes; on unlock, if the file version is older, re-encrypt and rewrite. This lets you ship Argon2id without orphaning anyone's existing `~/.omniterm-vault.json`.

**Frontend:**
- Add a host-key-prompt modal (fingerprint + accept/reject/always) wired to a Go event — mirrors your existing master-password modal pattern.
- A Keychain view, a tunnels/port-forwarding panel, and a transfer-progress UI for SFTP. Keep using CSS variables so themes stay trivial.

**Server stack (Phase 6+, separate repo):**
- Write it in **Go** too — shared crypto/data-model code between client and server, one language for contributors. A standard library `net/http` service (or a light router like chi) is plenty; avoid heavy frameworks.
- **Postgres** for the managed/team deployment; **SQLite** as the zero-dependency option for single-box self-host. Use an interface over the store so both work.
- The server only handles ciphertext + metadata + auth + RBAC enforcement + audit logging. Keep all encryption in shared client-side code; the server should have **no** code path that could decrypt user data.
- Crypto for sharing: `golang.org/x/crypto/nacl/box` or `curve25519` + an AEAD for key-wrapping; `crypto/ed25519` for signing entries. Reuse `argon2` for the auth-key derivation.
- Ship a `docker-compose.yml` and a single static binary for self-host. SSO/SAML and SCIM live in a separate enterprise module (see §9).

---

## 9. Open-source project setup & licensing for monetization

**Licensing — this is now a business decision, not just an etiquette one.** Because you plan to sell a managed service built on the same code, a purely permissive license would let a competitor host your server and sell against you without contributing back. Recommended structure:

- **Client (desktop app): Apache-2.0.** Maximizes adoption, contribution, and trust; the explicit patent grant is a sensible default for a tool that ships crypto. You *want* the client everywhere.
- **Server: AGPLv3.** Network copyleft means anyone offering a modified OmniTerm server *as a service* must publish their changes. It stays OSI-approved open source (self-hosters are unaffected) while removing the incentive for a closed-source SaaS clone.
- **Enterprise module (SSO/SAML, SCIM, advanced audit, policies): source-available or commercial.** Kept in a separate directory/repo under a non-open license (BSL or a commercial EULA). This is the open-core split (GitLab/Sentry) and is where enterprise revenue concentrates.
- **Require a CLA / DCO** from contributors so you retain the right to dual-license — i.e. sell commercial licenses to companies that can't accept AGPL. Without this you lose the ability to monetize cleanly later.

Trade-off to weigh: AGPL deters some corporate self-hosting and contribution. If broad corporate self-host adoption matters more than SaaS protection, Apache-2.0 for the server with enterprise features as the paid layer is the looser alternative. Decide before you take outside contributions — relicensing later is painful.

**Repository structure:** consider a monorepo (`/desktop`, `/server`, `/enterprise`, `/shared-crypto`) with per-directory `LICENSE` files, or separate repos. Monorepo keeps the shared crypto/data-model in one place, which matters because client and server must agree exactly on formats.

**Repository hygiene:**
- `README.md` — what it is, the local-first/offline promise **and** the optional zero-knowledge server, screenshots/GIFs (UX sells), per-OS install, self-host quickstart, and an explicit, honest security-status section.
- `SECURITY.md` — the threat model from §5 (now including the zero-knowledge server guarantees), supported versions, and a private disclosure channel. For a credential tool this is essential and signals seriousness.
- `CONTRIBUTING.md` — build steps (`wails dev`, `wails build`, server `docker-compose`), the architecture, coding conventions, tests, and the CLA/DCO requirement.
- `CODE_OF_CONDUCT.md`, issue/PR templates, and a `ROADMAP.md` (this document, trimmed).

**CI/CD (GitHub Actions):**
- On PR: `go vet`, `go test ./...`, `govulncheck`, `gosec`, `npm ci && npm run build`, frontend lint.
- On tag: matrix build for Windows/macOS/Linux via `wails build`, attach artifacts + checksums to a GitHub Release.

**Be honest in the README.** List the known weak spots until they're fixed (KDF, host-key verification, Windows-only RDP). Transparency is exactly the trust advantage an open-source tool has over a closed one — use it, don't hide it. A "Security status" table that turns red→green as Phase 1/2 land is a great motivator and a great signal. When the server ships, publish the zero-knowledge design (and ideally a third-party audit) — for a paid managed service, a verifiable "we can't read your data" claim is your strongest selling point against Termius.

**Community:** good "good first issue" labels (the network scanner and snippet wiring are approachable starter tasks), a clear architecture doc, and fast PR review will do more for adoption than any feature.

---

## 10. Differentiation & long-term vision

OmniTerm wins by being the thing neither competitor is: **open, local-first, and zero-knowledge — yet able to scale to teams and a managed service.**

- vs **Termius**: same terminal-first polish and Keychain/snippets/forwarding, plus sync and team vaults — but open source, with a self-host option, and zero-knowledge by design rather than by promise. You can verify the claim in the code. Likely cheaper, too.
- vs **RDM**: similar multi-protocol breadth (SSH + RDP + later VNC), RBAC, and audit, but far lighter, cross-platform-equal, and free at the core — without committing to Devolutions Server infrastructure or enterprise pricing.
- **Unique angles**: (1) the open-core + zero-knowledge combination — "self-host it, or let us host it, and either way we can't read your vault"; (2) the live multi-host telemetry dashboard built on your existing poller — "see the health of every box you manage in one pane," which neither competitor leads with.

**Sequencing the business:** Phases 1–4 earn technical credibility and a community (free, local, open). Phases 5–6 deliver the features people will pay for convenience on (sync, biometrics). Phases 7–8 turn that into team and managed revenue. Don't rush to monetize — a trusted, widely-used free client is the funnel that makes the managed service viable. The single-operator / homelab / small-team-without-budget audience is large and underserved, and it's exactly your beachhead before you sell upward to teams.

---

## 11. Appendix: feature parity matrix

Legend: ✅ have · 🟡 partial / planned · ❌ missing

| Capability | OmniTerm (today) | After roadmap | Termius | RDM |
|---|---|---|---|---|
| Interactive SSH (PTY, multi-session) | ✅ | ✅ | ✅ | ✅ |
| Host-key verification | ❌ | ✅ (Phase 1) | ✅ | ✅ |
| Strong KDF (Argon2id) | ❌ | ✅ (Phase 1) | ✅ | ✅ |
| SSH key auth | ❌ | ✅ (Phase 2) | ✅ | ✅ |
| SSH agent / forwarding | ❌ | ✅ (Phase 2) | ✅ | ✅ |
| Jump hosts | ❌ | ✅ (Phase 2) | ✅ | ✅ |
| Snippets / macros | 🟡 model only | ✅ (Phase 2) | ✅ | ✅ |
| Port forwarding / tunnels | ❌ | ✅ (Phase 2) | ✅ | ✅ |
| SFTP browse | ✅ listing | ✅ full (Phase 2) | ✅ | ✅ |
| RDP (Windows) | ✅ | ✅ | ✅ | ✅ |
| RDP (Linux/macOS) | ❌ | ✅ (Phase 3) | ✅ | ✅ |
| VNC / other protocols | ❌ | 🟡 (Phase 3+) | partial | ✅ 50+ |
| Encrypted local vault | ✅ AES-GCM | ✅ hardened | ✅ | ✅ |
| Biometric / HW-key unlock | ❌ | ✅ (Phase 5) | ✅ | ✅ |
| Cloud sync (zero-knowledge) | ❌ | ✅ (Phase 6) | ✅ | ✅ |
| Self-hostable sync server | ❌ | ✅ (Phase 6) | ❌ | 🟡 (own server) |
| Live telemetry dashboard | ✅ basic | ✅ rich (Phase 5) | ❌ | 🟡 |
| Team vaults / RBAC | ❌ | ✅ (Phase 7) | ✅ | ✅ |
| Audit log | ❌ | ✅ (Phase 7) | ✅ | ✅ |
| Managed subscription service | ❌ | ✅ (Phase 8) | ✅ | ✅ |
| Open source | — | ✅ (open core) | ❌ | ❌ |
| Free local app, no account needed | ✅ | ✅ | partial | partial |
| Works fully offline | ✅ | ✅ (always) | ❌ | partial |

---

*This document is a living roadmap — keep the security-status section honest and update the parity matrix as phases land.*
