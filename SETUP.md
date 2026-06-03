# OmniTerm — Agent Setup (start here)

You don't need any existing agents — this folder creates them from scratch.

## What's in here
```
CLAUDE.md                          → project memory, auto-loaded every session
.claude/agents/
  go-backend-engineer.md           → Go / Wails backend specialist (Sonnet)
  react-ui-engineer.md             → React + TS UI specialist (Sonnet)
  security-reviewer.md             → audits crypto/secrets/zero-knowledge (Opus)
  code-reviewer.md                 → enforces naming/DRY/modular/clean (Sonnet)
  test-engineer.md                 → Go + frontend tests, CI (Sonnet)
  docs-keeper.md                   → keeps docs/README in sync (optional, Sonnet)
```

## Install (copy into your repo root)
1. Copy `CLAUDE.md` to the root of your OmniTerm repo.
2. Copy the `.claude/` folder to the root of your repo (merges with any existing `.claude/`).
3. Put the two planning docs in `docs/`:
   - `docs/PROJECT-PLAN.md`  (OmniTerm-Project-Plan.md)
   - `docs/UI-PLAN.md`       (OmniTerm-UI-Development-Plan.md)
   The agent prompts reference these exact paths — keep the names or update the references.

## Prerequisite
You need Claude Code (the agentic coding tool) installed and pointed at your repo. Subagents
live in `.claude/agents/` and are recognized automatically.

## Verify & run
1. In your repo, open Claude Code and run `/agents` — you should see the six agents listed.
2. Run the main session on Opus (it acts as tech lead / orchestrator).
3. First task: "Read CLAUDE.md and docs/. Let's start Phase 0 and UI-0 — scaffold the project,
   create styles/tokens.css, and extract the Button + Modal primitives."
4. From then on, follow the loop: implement (engineer agent) → security-reviewer (if it touches
   crypto/auth/secrets) → code-reviewer → test-engineer → integrate.

## Notes
- These prompts intentionally repeat the core standards from CLAUDE.md, because subagents run in
  their own context and don't inherit skills. That redundancy is deliberate.
- Models: main session Opus; engineers/reviewers/tests Sonnet; security-reviewer Opus. Adjust in
  each file's frontmatter if your plan/budget differs.
- See OmniTerm-Agent-Workflow.md for the full explanation of how this all fits together.
