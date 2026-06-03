# OmniTerm — UI Development Plan

*Companion to the main project plan. This is the design-system source of truth and the UI roadmap. Subagent prompts (see §11) are generated **from** this document, not instead of it.*

> Why this exists separately: UX is OmniTerm's main competitive wedge. Termius wins largely on interface polish; to match or beat it we need a deliberate design effort, not ad-hoc screens. This plan turns "make it look good" into a system that any contributor — human or AI subagent — can execute consistently.

---

## Table of contents
1. UI principles (the north star)
2. Aesthetic direction (commit to one)
3. Design tokens (the foundation)
4. Information architecture & navigation
5. Component inventory
6. Component states & interaction rules
7. Key screens & flows
8. Accessibility & keyboard-first design
9. Tooling & code structure
10. UI roadmap (phased, aligned to features)
11. Plan vs subagent prompts — the workflow (+ reusable template & examples)

---

## 1. UI principles (the north star)

OmniTerm is a **power-user instrument**, not a consumer app. Every UI decision is judged against these:

1. **Terminal-first.** The terminal is the hero. Chrome (sidebar, tabs, panels) serves it and recedes when not needed. Never let UI compete with the content of a session.
2. **Fast and keyboard-driven.** Sysadmins live on the keyboard. A command palette, global shortcuts, and full keyboard navigation are requirements, not extras.
3. **Dense but calm.** This tool shows a lot (host trees, sessions, telemetry). Density is fine; visual noise is not. Use hierarchy, spacing, and restraint so a busy screen still feels quiet.
4. **Trustworthy.** It holds credentials. Security-relevant moments (unlock, host-key prompts, key exposure) must look deliberate and legible — never like a dismissible nag.
5. **Distinctive, not generic.** Avoid AI-slop defaults (Inter/Roboto, purple-on-white gradients, cookie-cutter card grids). OmniTerm should have a recognizable visual identity — see §2.
6. **Theme-true.** Light and dark are both first-class; the user-configurable accent must work across the whole system. Tokens, not hard-coded colors.

---

## 2. Aesthetic direction (commit to one)

**Chosen direction: "Calm command center" — refined industrial/utilitarian, dark-first.**

Think instrument panel or cockpit: quiet, precise, and information-dense, with one sharp signal color for action and status. Your existing glassmorphism becomes a *signature texture used with restraint* — frosted panels floating over a deep, faintly textured background — rather than bubbly translucency everywhere.

- **Mood:** quiet confidence, precision, depth. Surfaces feel layered (background → panel → card → overlay), not flat.
- **The one memorable thing:** the layered "depth + frosted glass + single electric accent" treatment, plus a genuinely good terminal typeface. That combination is what someone screenshots.
- **Restraint rule:** glass only on floating/overlay surfaces (sidebar, modals, command palette, popovers). Content surfaces (terminal, file browser) stay solid for legibility.

**Typography (avoid generic).** Pair a characterful technical UI face with a high-quality mono:
- **UI:** IBM Plex Sans (technical heritage, distinctive without being loud) — alternatives: Hanken Grotesk, Geist. *Avoid Inter/Roboto/Arial.*
- **Mono (terminal + data + code):** JetBrains Mono or IBM Plex Mono (free, excellent ligatures/legibility) — premium alternatives if budget allows: Berkeley Mono, MonoLisa, Commit Mono.
- Set a deliberate type scale (below). Use the mono not just in the terminal but for hostnames, ports, IPs, fingerprints, and key data — it reinforces the "technical instrument" identity.

**Color philosophy.** Dominant neutral surfaces + one sharp accent + clear semantic status colors. A dark, slightly desaturated base (not pure black) with a single electric accent (default suggestion: a precise cyan/teal *or* amber — user-configurable). Status colors (success/warn/error/info) are reserved for meaning, never decoration.

---

## 3. Design tokens (the foundation)

Everything is a CSS variable so the whole system re-themes from one place — this is also what lets subagents stay consistent. Formalize what you already have into a token file (`tokens.css`).

**Color (semantic, both themes):**
```css
:root {
  /* surfaces — layered depth */
  --surface-base:    /* app background, deepest */;
  --surface-panel:   /* sidebar, frosted */;
  --surface-card:    /* cards, list rows */;
  --surface-overlay: /* modals, popovers, palette */;
  --surface-terminal:/* solid, max-legibility */;

  /* text */
  --text-primary; --text-secondary; --text-muted; --text-inverse;

  /* lines & elevation */
  --border-subtle; --border-strong; --focus-ring;
  --shadow-1; --shadow-2; --shadow-overlay;

  /* accent (user-configurable) */
  --accent; --accent-hover; --accent-muted; --on-accent;

  /* semantic status */
  --success; --warning; --danger; --info;
  /* connection status: connected / connecting / disconnected / error */
  --status-connected; --status-connecting; --status-down;

  /* glass */
  --glass-blur: 16px; --glass-bg: /* translucent surface */; --glass-border;
}
```
Provide a `[data-theme="light"]` override block. The accent is set at runtime from the user's preference — derive `--accent-hover`/`--accent-muted` from it in JS so any chosen accent stays coherent.

**Type scale:** `--font-ui`, `--font-mono`; sizes `xs 12 / sm 13 / base 14 / md 16 / lg 18 / xl 22 / 2xl 28`; weights 400/500/600; line-heights tuned tight for data, looser for prose. (14px base — this is a dense pro tool, not a marketing site.)

**Spacing scale:** 2 / 4 / 6 / 8 / 12 / 16 / 20 / 24 / 32 / 48 (px). Use the scale only — no arbitrary margins.

**Radii:** `sm 4 / md 6 / lg 10 / pill 999`. **Motion:** durations 80/120/200ms, easing `cubic-bezier(0.2,0,0,1)`; respect `prefers-reduced-motion`.

Ship these as the single styling contract. Every component and every subagent prompt references token names, never raw hex.

---

## 4. Information architecture & navigation

Map to your existing sidebar + tabbed-panel shell, formalized:

- **Left sidebar (frosted):** the connection tree — vaults → groups/folders → hosts, with tags and search/filter at top. Status dots per host (connected/down). Collapsible. This is the primary navigation.
- **Main panel (solid):** tabbed sessions. Each tab is a session (SSH terminal, SFTP browser, RDP launch, etc.) with a close affordance and a connection-status indicator. Supports split view later (Termius-style).
- **Command palette (⌘/Ctrl-K):** the keyboard fast-path — connect to host, run snippet, open settings, switch theme, start port-forward. Non-negotiable for this audience.
- **Status bar (bottom):** the live telemetry strip you already have (CPU/mem/disk/uptime of the active session), plus vault lock state and sync status (later).
- **Right inspector (contextual, collapsible):** host details, SFTP transfer queue, tunnels list, telemetry detail. Appears only when relevant.

Keep the global shell stable; only the inspector and tab content change. Stability reduces cognitive load for a tool people stare at all day.

---

## 5. Component inventory

The reusable library to extract (build these once, compose everywhere). Each must support all states in §6 and theme via tokens.

**Primitives:** Button (primary/secondary/ghost/danger), IconButton, Input, PasswordInput (with reveal + strength for the master password), Select, Toggle, Checkbox, RadioGroup, Tooltip, Tag/Chip, Badge (status), Avatar/Initial (for team later), Spinner, ProgressBar, Skeleton.

**Composite / app-specific:**
- **HostTree / Sidebar navigator** — folders, tags, search, status dots, drag-to-reorder later.
- **ConnectionCard / HostListRow** — name (mono host), tags, protocol icons (lucide), quick-connect, last-connected.
- **TabBar + Tab** — session tabs with status, close, overflow handling.
- **TerminalPane** — wraps xterm.js (fit + webgl); toolbar (font size, copy mode, snippet runner, search-in-buffer); theme synced to tokens.
- **SFTPBrowser** — dual-pane or single-pane file list, breadcrumb, upload/download, drag-drop, **TransferQueue** with per-item progress.
- **TunnelsPanel** — list of active local/remote/dynamic forwards with start/stop and state.
- **TelemetryWidgets** — Sparkline, GaugeRing, StatTile; compose into the status bar and a fuller dashboard.
- **KeychainView** — keys/identities/credentials list, generate/import flows, "referenced by N hosts".
- **CommandPalette** — fuzzy search over actions/hosts/snippets.
- **Modals/Sheets:** MasterPasswordUnlock, HostKeyPrompt (TOFU), ProfileEditor (SSH/RDP), ConfirmDialog (destructive), SettingsSheet.
- **Feedback:** Toast/Notification, InlineAlert, EmptyState (with a helpful first action), ErrorState.
- **Later (server/team):** MemberList, RoleBadge, VaultPicker, AuditLogTable, ShareSheet, SyncStatusIndicator.

Document each in Storybook (§9) with its props and every state.

---

## 6. Component states & interaction rules

Define these once, apply to all interactive components:

- **States:** default, hover, focus-visible (always a visible `--focus-ring` — keyboard users depend on it), active/pressed, selected, disabled, loading, error.
- **Async actions** (connect, transfer, scan): never block the UI silently. Show inline loading; stream progress where you can (you already use `runtime.EventsEmit` — wire it to ProgressBar/Toast).
- **Destructive actions** (delete profile, remove member, overwrite file): ConfirmDialog with the danger color; require explicit confirm, no instant delete.
- **Security moments:** MasterPasswordUnlock and HostKeyPrompt are modal and focus-trapped; HostKeyPrompt shows the fingerprint in mono and offers reject / accept-once / always-trust with a clear MITM warning on mismatch.
- **Empty & error states are designed, not afterthoughts:** every list/panel has a deliberate empty state with a primary action ("Add your first host") and a readable error state.

---

## 7. Key screens & flows

Design these end-to-end (wireframe → tokens → component composition). Roughly in roadmap order:

1. **Unlock flow** — vault-locked screen → MasterPasswordUnlock → main shell. Auto-lock on idle returns here.
2. **Add/edit connection** — ProfileEditor for SSH/RDP: name, host, port, user, auth (password/key/agent), folder, tags, snippets-on-connect, jump host.
3. **Connect + first-contact** — quick-connect from tree → (if new host) HostKeyPrompt → live TerminalPane. This flow *is* the product; make it feel instant and safe.
4. **Multi-session terminal** — tabs, split view, snippet runner, search-in-buffer, broadcast-to-split (later).
5. **SFTP transfer** — browse, drag-drop, TransferQueue with progress, conflict handling.
6. **Port forwarding** — create/start/stop forwards; TunnelsPanel state.
7. **Keychain** — generate/import keys, see references, passphrase handling.
8. **Telemetry dashboard** — multi-host overview built on the poller; sparklines, alerts. (A genuine differentiator — give it real design love.)
9. **Settings & theming** — theme toggle, accent picker (live-applies to tokens), font choices, shortcuts.
10. **Server/team (later phases):** sign-in/account, VaultPicker, ShareSheet, MemberList + roles, AuditLogTable, SyncStatusIndicator.

---

## 8. Accessibility & keyboard-first design

Not optional for a tool used all day by keyboard-heavy users:
- **Full keyboard nav:** every action reachable without a mouse; logical tab order; command palette as the universal accelerator. Document the shortcut map.
- **Visible focus** everywhere (`--focus-ring`); never remove outlines without replacing them.
- **Modals:** focus-trap, `Esc` to close (except where destructive/confirm), restore focus on close, correct ARIA roles/labels.
- **Contrast:** meet WCAG AA in *both* themes and for *any* chosen accent — clamp/adjust derived accent shades so user-picked colors can't break legibility.
- **Motion:** honor `prefers-reduced-motion`.
- **Screen-reader basics:** label icon-only buttons, announce connection status changes and transfer completion via a live region.

---

## 9. Tooling & code structure

Tied to your React 18 + TS + Vite + Wails stack:

- **Styling:** stay with CSS variables + CSS Modules (or vanilla-extract for type-safe tokens). It fits your existing approach and keeps the glass/theme system simple. If you want primitives, add **Radix UI** (headless, accessible) and style it with your tokens — you get correct focus-trap/aria for modals, menus, tooltips without adopting someone else's look. *Avoid a heavy opinionated UI kit; it fights the custom aesthetic.*
- **Component dev:** add **Storybook** — build and review each component in isolation across states/themes. This is also where subagents should target work, so components stay decoupled from app wiring.
- **Structure:**
  ```
  frontend/src/
    styles/tokens.css        # the single styling contract (§3)
    ui/                      # primitives (Button, Input, Modal, ...)
    components/              # app-specific (HostTree, TerminalPane, ...)
    features/               # screens/flows wired to wailsjs bindings
    hooks/  lib/  icons/
  ```
- **Constraints to encode in every prompt:** Wails environment (no browser storage — use Go vault via bindings; state via React state/context), event streaming via `runtime.EventsEmit`, lucide-react for icons, tokens-only colors.
- **Visual regression (later):** Storybook + Chromatic or Playwright screenshots to catch UI drift as subagents contribute.

---

## 10. UI roadmap (phased, aligned to the feature roadmap)

UI work mirrors the feature phases — don't design screens for features that don't exist yet.

- **UI-0 — Design-system foundation (do first):** write `tokens.css`, pick fonts, set up Storybook, extract primitives (Button/Input/Modal/Toast/etc.), and refactor the *existing* screens onto tokens. This unblocks everything and makes subagent output consistent.
- **UI-1 — Security moments (with feature Phase 1):** redesign MasterPasswordUnlock; build HostKeyPrompt. These define the "trustworthy" tone.
- **UI-2 — Core workflow polish (with Phase 2):** ProfileEditor (key/agent/jump host), KeychainView, snippet runner, TunnelsPanel, SFTPBrowser + TransferQueue.
- **UI-3 — Breadth & dashboard (with Phase 3/5):** RDP/VNC launch UI, the full telemetry dashboard, settings/theming, command palette refinement.
- **UI-4 — Server/team (with Phases 6–8):** account/sign-in, VaultPicker, ShareSheet, MemberList + roles, AuditLogTable, SyncStatusIndicator.

---

## 11. Plan vs subagent prompts — the workflow

**The recommendation, stated plainly:** keep *this plan* as the durable source of truth, and generate *subagent prompts* from it per task. They are layers, not alternatives:

| | UI Plan (this doc) | Subagent prompt |
|---|---|---|
| Lifespan | Durable, versioned | Disposable, per task |
| Scope | The whole system | One component/screen |
| Owner | You | Generated from the plan |
| Risk if used alone | (none — it's the base) | Generic, inconsistent UI; reinvented tokens |

A subagent prompt with no design system produces a different-looking UI every time. A plan with no execution prompts never ships. So: **plan first, then derive tight, self-contained prompts** that (a) embed the relevant tokens/constraints, (b) name the exact component and its states, and (c) give acceptance criteria. Below is a reusable template and two filled examples.

### 11.1 Reusable subagent-prompt template

```
ROLE: You are building one UI component for OmniTerm, a Wails v2 (Go) + React 18 +
TypeScript + Vite desktop app. Match the existing design system exactly.

DESIGN SYSTEM (do not invent your own):
- Colors/spacing/type/radii/motion come ONLY from styles/tokens.css CSS variables
  (e.g. var(--surface-overlay), var(--accent), var(--text-primary)). Never hard-code hex.
- Fonts: var(--font-ui) for UI, var(--font-mono) for hosts/ports/IPs/fingerprints/data.
- Aesthetic: refined industrial, dark-first, layered depth; glass (var(--glass-*)) ONLY on
  floating/overlay surfaces; content surfaces stay solid.
- Icons: lucide-react. Styling: CSS Modules + tokens. Headless primitives: Radix where useful.

ENVIRONMENT CONSTRAINTS (hard rules):
- NO browser storage (localStorage/sessionStorage). State via React state/context;
  persistence goes through Go via wailsjs/go/main/* bindings.
- Stream async updates via events from runtime.EventsEmit; show progress, never block silently.

TASK: <component name + one-line purpose>
PROPS / DATA: <typed props; which wails binding it calls, if any>
STATES TO IMPLEMENT: default, hover, focus-visible (visible --focus-ring), active,
  selected, disabled, loading, error, empty (as applicable)
BEHAVIOR: <interactions, keyboard, validation>
ACCESSIBILITY: focus order, ARIA roles/labels, Esc/Enter handling, AA contrast in both themes
DELIVERABLE: a Storybook story covering every state + the component file under ui/ or
  components/. TypeScript, no `any`. Self-contained; no app wiring beyond named props.

DO NOT: introduce new colors/fonts, add a UI kit, use browser storage, or block the UI on async.
```

### 11.2 Example A — HostKeyPrompt modal (security moment)

```
TASK: HostKeyPrompt — a focus-trapped modal shown on first connect (TOFU) or on host-key
mismatch, so the user can verify a server's fingerprint before trusting it.
PROPS: { host: string; port: number; fingerprint: string; algorithm: string;
  isMismatch: boolean; onAccept(scope: 'once'|'always'): void; onReject(): void }
STATES: default (new host), danger (isMismatch=true — prominent MITM warning using
  var(--danger)), loading (while persisting decision), focus states.
BEHAVIOR: fingerprint shown in var(--font-mono), selectable; three actions — Reject (default
  focus), Trust once, Always trust; Esc = reject. On mismatch, lead with a clear warning and
  make Trust actions visually secondary.
ACCESSIBILITY: role="dialog" aria-modal, labelled title, focus trap, focus restore on close.
DELIVERABLE: ui/HostKeyPrompt + story with new-host and mismatch variants in both themes.
```

### 11.3 Example B — TransferQueue (SFTP progress)

```
TASK: TransferQueue — a panel (in the right inspector) listing active/recent SFTP transfers
with live progress, driven by events from the Go SFTP layer.
PROPS: { transfers: Transfer[]; onCancel(id): void; onClearCompleted(): void }
  Transfer = { id; name; direction:'up'|'down'; bytes; total; status:'active'|'done'|'error'; speed }
STATES: active (animated ProgressBar in var(--accent)), done (success check), error
  (var(--danger) + retry), empty ("No transfers yet"), loading none (event-driven).
BEHAVIOR: subscribe to transfer-progress events (runtime.EventsEmit) and update in place;
  filename in var(--font-mono); cancel per item; clear-completed action.
ACCESSIBILITY: list semantics; announce completion/error via a live region; keyboard-cancelable.
DELIVERABLE: components/TransferQueue + story with active/mixed/empty/error states, both themes.
```

**Operating rhythm:** finish UI-0 (tokens + primitives + Storybook) yourself so the system exists, then fan out per-component work to subagents using the template — each prompt points back to the tokens and constraints here. Review subagent output against §6 (states) and §8 (a11y) before merging.

---

*Living document — update tokens, the component inventory, and the shortcut map as the UI evolves. Subagent prompts should always be regenerated from the current version, never drift from it.*
