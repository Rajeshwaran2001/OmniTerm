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

## Workflow
Main session = tech lead: plan from the roadmap, delegate to specialist subagents, review.
Use security-reviewer for any crypto/auth/secret-handling change. Use code-reviewer after
every implementation. Keep changes small and reviewable.
