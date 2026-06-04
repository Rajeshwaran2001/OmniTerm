# OmniTerm — Project Memory (read this first)

OmniTerm is a local-first, open-source remote-access workbench (SSH/SFTP/RDP +
network tools) with an optional zero-knowledge sync/team server. Desktop app:
Wails v2 (Go) + React 18 + TypeScript + Vite; terminal via xterm.js; icons
lucide-react; local encrypted vault at ~/.omniterm-vault.json.

## Source of truth — do not invent, read these
- docs/PROJECT-PLAN.md  → architecture, security model, roadmap (Phases 0–8). Follow the
  phase you're told to; respect the binding/manager model and the zero-knowledge rule.
- docs/UI-PLAN.md       → design system, tokens, components, UI roadmap. ALL styling comes
  from styles/tokens.css variables. Never hard-code colors/fonts/spacing.

## Engineering standards (NON-NEGOTIABLE — act as an experienced developer)
Naming:
- Go: lowercase package names; PascalCase exported / camelCase unexported; initialisms
  ALL-CAPS (SSHManager, RDPManager, connectionID); wrap errors with %w; never ignore errors.
- TS/React: PascalCase components (one per file, filename matches); useX hooks; camelCase
  vars/funcs; UPPER_SNAKE consts; is/has/should booleans; handleX (local) / onX (props);
  NO `any`, explicit return types on exports.
File organization:
- Backend: one package per domain (vault, crypto, sshmgr, rdpmgr, netscan, sync); shared
  types/crypto in shared packages; server is its own module. Tests co-located (*_test.go).
- Frontend: styles/ ui/ components/ features/ hooks/ lib/ icons/. Co-locate each component
  with its .module.css, .stories.tsx, .test.tsx, index.ts. One responsibility per file;
  split files >~300 lines / funcs >~50 lines.
DRY / clean / modular:
- Single source of truth: tokens.css for styling; one shared package for cross-boundary
  types; ONE crypto implementation shared by client and server.
- Extract shared logic; rule of three for incidental dup. Compose, don't copy.
- Program to interfaces for variants (RDPBackend, Store). Name all constants. No dead code,
  no leftover debug prints, no commented-out blocks.

## Hard environment rules
- NO browser storage (localStorage/sessionStorage). Persist via Go through
  wailsjs/go/main/* bindings. UI state via React state/context.
- Stream async updates with runtime.EventsEmit; never block the UI silently.
- Security: Argon2id KDF (never sha256 of password); real host-key verification (never
  InsecureIgnoreHostKey); the server is zero-knowledge — it must have NO code path that can
  decrypt user data; NEVER log secrets.

## Definition of Done
Follows the standards above; builds (go build + npm run build); has tests for new logic
(security paths first); exported APIs documented; no token/type/crypto duplication; passed
the relevant reviewer agent.

## Phase progress
- UI-0  ✅ tokens.css, IBM Plex Sans + JetBrains Mono, accent.ts, Button + Modal + Input +
         PasswordInput + Select + Toast primitives, Storybook 8, Vitest; all screens off
         compat shim; TerminalTab font/color tokens; 31 tests passing.
- Phase 0 ✅ git, LICENSE, README, SECURITY.md, CONTRIBUTING.md, CODE_OF_CONDUCT.md,
           .gitignore, CI (ci.yml + govulncheck + npm audit), release workflow (release.yml).
- Phase 1 ✅ Argon2id KDF (time=3,mem=64MB,p=4), TOFU known-hosts, auto-lock, memory zeroing.
- Phase 2 ✅ SSH key auth, Keychain (Ed25519/ECDSA/RSA), agent forwarding, jump hosts,
           snippets/macros wired, port forwarding (local+SOCKS5), E2E identity keypair
           (GetOrCreateIdentityKey), full SFTP (upload/download/delete/rename/mkdir).
- Phase 3 ✅ RdpBackend interface (Windows mstsc/Linux xfreerdp/macOS), VncManager,
           cross-platform build matrix (CI+release), govulncheck + npm audit in CI.
- Phase 4 ✅ Security-critical test coverage: 40 Go tests across vault KDF (Argon2id
           round-trip, tamper, wrong-pw, memory-zeroing, parameter pin), known-hosts
           (TOFU, mismatch, persistence, non-std port, InsecureIgnoreHostKey source
           guard), key-wrapping (WrapKey/UnwrapKey, wrong key, tamper, revocation).
           `key_wrap.go` (X25519 + NaCl box) written as Phase 6 groundwork.
           `addKnownHostToFile` refactored for path-injectability; `interface{}` → `any`;
           VNC unused param removed. All security gaps from reviewer addressed.
- Phase 5A ✅ OS keychain biometric unlock: keychain.go (KeychainAvailable/Store/Load/Clear,
            X25519 NaCl box, go-keyring, no CGo); VaultUnlock.tsx silent-unlock flow +
            "Remember unlock" checkbox; SettingsModal.tsx keychain section; 4 VaultUnlock
            component tests (silent unlock, stale-entry fallthrough, setup mode guard);
            STRENGTH_COLORS token fix. Security-reviewer APPROVED.
- Phase 5B ✅ Telemetry dashboard: multi-host telemetry (hostname on SshSessionBundle,
            GetActiveSessions binding), alert thresholds (SetAlertThresholds, alertBreaches
            pure helper, telemetry:alert events), statSession race fix in Disconnect.
            SparkLine UI primitive (hand-rolled SVG, ui/SparkLine/); TelemetryDashboard
            component (60-sample ring buffers, stale detection, alert highlight with
            --warning/--danger tokens, EventsOn return-value cleanup). 46 frontend tests
            passing; all Go tests passing. Code-reviewer APPROVED.
- Phase 5C ✅ Terminal polish: TelemetryDashboard wired into Tabs.tsx (collapsible panel,
            chevron toggle, renders only when connected sessions exist). TerminalToolbar
            component (font-size +/- clamp 8–28, broadcast toggle with isBroadcastingRef,
            theme import button). lib/termThemes.ts parses .itermcolors (DOMParser, RGB
            0–1 → #rrggbb with zero-padding) and base16 JSON → xterm ITheme. Theme/font
            applied live via terminal.options. 58 frontend tests passing. Code-reviewer APPROVED.
- UI-0 audit ✅ Token drift fixed: SystemMonitorBar fully tokenised (CSS module,
             EventsOn unsubscribe fix); TunnelsPanel badge px → tokens; Tabs.tsx
             named constants; VaultUnlock stories; HostKeyPrompt tests (5 tests).
             67 frontend tests passing.
- Phase 6 ✅ Complete zero-knowledge sync:
            Server: Chi router, /health, /auth/{register,login}, /sync/{push,pull},
            DELETE /sync/items/{id}. VaultItem store (SQLite + Postgres stub).
            Bearer-token auth middleware, account-scoped delete, 1 MiB push cap.
            Security-reviewer APPROVED (no CRITICAL/HIGH).
            Client: SyncManager (sync_manager.go) — Argon2id key split (§6.2):
            "omniterm-auth:"+password+authSalt → auth key (sent); vault salt → enc key
            (never sent). requireHTTPS enforcement (loopback exemption). Session token
            encrypted at rest with vault key. atomic config writes (0600). Push/Pull
            offline-safe. Security-reviewer APPROVED after H-1 (HTTPS) + M-1 (body
            zeroing) fixes. Wired in main.go.
            UI: SyncStatusIndicator (sidebar, polls 30s, Push/Pull buttons, error
            alerts); SettingsModal sync section (connect/disconnect form).
            100 frontend tests + 12 Go sync tests passing.
- UI pending items ✅ (2026-06-04):
  - TransferQueue component (EventsOn, ProgressBar, Dismiss, Clear completed;
    replaces inline SftpBrowser queue; 8 tests). Code-reviewer APPROVED.
  - Command Palette (⌘K/Ctrl+K, glass overlay, fuzzy filter, ranked results,
    keyboard nav, aria; mounted in App.tsx; --overlay-scrim token added;
    8 tests). Code-reviewer APPROVED.
  - Batch stories/tests: all 11 components now have co-located stories;
    KeychainView, TunnelsPanel, SftpBrowser, SettingsModal also have tests.
    96 frontend tests passing. Code-reviewer APPROVED.
- Phase 7 ✅ Team vaults, RBAC, audit log (server-side only):
            Store: Role type (owner/admin/member/read-only), Team, TeamMember,
            TeamVault, AuditEvent; 14 new Store methods; SQLite schema with
            FK enforcement (?_foreign_keys=on — H-2 fix).
            RBAC (internal/rbac/): pure rank-based helpers; CanManageRole uses
            strict rank[target] < rank[actor] (H-1 fix: peer-demotion bypass).
            HTTP: /teams CRUD, /teams/:id/members (add/list/patch/delete),
            /teams/:id/vaults, /teams/:id/audit. accountID always from auth
            context. Member removal bumps content_key_version. Last-owner
            removal/demotion → 409. Audit events metadata-only.
            Security-reviewer APPROVED after H-1 (peer-demotion) + H-2
            (FK enforcement / phantom public-key injection) fixes.
- UI pending items ✅ (2026-06-04):
  - TransferQueue component (EventsOn, ProgressBar, Dismiss, Clear completed;
    replaces inline SftpBrowser queue; 8 tests). Code-reviewer APPROVED.
  - Command Palette (⌘K/Ctrl+K, glass overlay, fuzzy filter, ranked results,
    keyboard nav, aria; mounted in App.tsx; --overlay-scrim token added;
    8 tests). Code-reviewer APPROVED.
  - Batch stories/tests: all 11 components now have co-located stories;
    KeychainView, TunnelsPanel, SftpBrowser, SettingsModal also have tests.
    96 frontend tests passing. Code-reviewer APPROVED.
- Phase 7 ✅ Team vaults, RBAC, audit — server + client + UI:
            Server (Phase 7 base): Chi routes /teams, /teams/:id/members,
            /teams/:id/vaults, /teams/:id/audit. RBAC (owner/admin/member/
            read-only, strict rank). AuditEvent metadata-only. SQLite FK
            enforcement. Security-reviewer APPROVED (H-1 peer-demotion fix,
            H-2 FK enforcement fix).
            Client Part A (team_manager.go): Wails-bound TeamManager.
            identityX25519 from Ed25519 seed. InviteMember: lookup + WrapKey
            client-side. GET /accounts/me for identity. AddTeamMember upsert
            for re-wrap path. Content keys zeroed on eviction/lock.
            Security-reviewer APPROVED (M-1 upsert, M-2 /me, L-1/L-2 zero).
            UI Part B: RoleBadge primitive, MemberList (canManage-filtered
            role Select), AuditLogTable (CSV export), ShareSheet (actorRole
            filtered options), lib/teamRoles.ts. tokens.css: --success-muted,
            --warning-muted. Code-reviewer APPROVED.
            UI Part C (4 files): TeamsSidebar (team list + detail overlay with
            MemberList/AuditLogTable tabs + ShareSheet invite); wired into
            App.tsx sidebar; VaultPicker dropdown in ProfileEditor (shows
            team vaults when sync configured). 119 frontend tests passing.
- Phase 8: not started.

## Workflow
Main session = tech lead: plan from the roadmap, delegate to specialist subagents, review.
Use security-reviewer for any crypto/auth/secret-handling change. Use code-reviewer after
every implementation. Keep changes small and reviewable.
