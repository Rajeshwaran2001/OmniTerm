# Contributing to OmniTerm

Thanks for your interest in OmniTerm. The desktop client is open source under **Apache-2.0**, and we want it to be easy to contribute to.

A **CLA/DCO is planned** so the project retains the right to dual-license (see [docs/PROJECT-PLAN.md §9](docs/PROJECT-PLAN.md)). It is not yet in place — we're flagging it now so contributors aren't surprised when it lands.

## Architecture in one paragraph

OmniTerm's backend is built from Go "managers" — `SshManager`, `RdpManager`, `Database`, `Vault`, and `NetworkScanner`. Each manager is bound to Wails and receives a `ctx` on startup; the React frontend calls them through generated `wailsjs/go/main/*` bindings. Sessions are keyed by a timestamp `connectionID` in a mutex-guarded map, and async updates (terminal output, telemetry, future progress/host-key prompts) stream back to the UI via `runtime.EventsEmit`. The frontend is organized as `styles/` (the single styling contract), `ui/` (primitives), `components/` (app-specific), `features/` (screens wired to bindings), plus `hooks/`, `lib/`, and `icons/`.

## Build & dev

**Prerequisites**

- Go 1.20+
- Node.js 18+ and npm
- Wails CLI: `go install github.com/wailsapp/wails/v2/cmd/wails@latest`

**App**

```bash
wails dev     # hot-reloading dev mode
wails build   # native executable in build/bin
```

**Frontend**

```bash
cd frontend
npm install
npm run build      # tsc + vite build
npm run storybook  # component workbench
npm test           # vitest
```

**Go**

```bash
go vet ./...
go test ./...
```

## Coding standards

A short summary — [CLAUDE.md](CLAUDE.md) is the authoritative, non-negotiable standard.

- **Go:** lowercase package names; PascalCase exported / camelCase unexported; ALL-CAPS initialisms (`SSHManager`, `connectionID`); wrap errors with `%w`; never ignore errors.
- **TS/React:** PascalCase components (one per file, filename matches); `useX` hooks; no `any`; explicit return types on exported functions.
- **Styling:** colors/spacing/type/radii come only from `styles/tokens.css` variables — never hard-code them.
- **No browser storage** (no `localStorage`/`sessionStorage`); persist through Go via the `wailsjs/go/main/*` bindings.
- **Never log secrets.**

See [CLAUDE.md](CLAUDE.md) for the full rules, file-organization conventions, and the Definition of Done.

## Good first issues

Approachable starter areas (see [docs/PROJECT-PLAN.md §9](docs/PROJECT-PLAN.md)):

- Improving the **network scanner**.
- **Wiring snippets/macros** — the data model exists; connect it to a "run on connect" action and a one-click snippet runner in the terminal toolbar.

## Pull requests

- Keep changes **small and reviewable**.
- It must build: `go build` and (in `frontend/`) `npm run build`.
- Add **tests for new logic — security-critical paths first**.
- Changes that touch crypto, auth, or secret handling go through the security reviewer; all implementations go through code review.
