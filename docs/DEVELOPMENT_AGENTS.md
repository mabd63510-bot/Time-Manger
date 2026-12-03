# Time Manger — ASTA Studio (Development Agents)

Status: Draft v0.1. ASTA Studio is the **developer** assistant built from Claude Code project
agents, skills and rules (R-180, R-181). It is completely separate from production **ASTA** (R-183).

## 1. Separation from production ASTA

| | ASTA (product) | ASTA Studio (development) |
|---|---|---|
| Who uses it | Every app user | The project owner / developers only |
| Runs in | The Time Manger app | Claude Code on the developer machine |
| Can do | Call validated app tools (tasks, calendar, notes…) | Read and edit source code, run tests, git |
| Never | Shell, source code, Claude Code tools, developer permissions | Read real user data, secrets, model weights |
| Ships to users | Yes | **Never** (the `.claude/` folder is development-only) |

Ordinary users never receive development permissions (R-184).

## 2. Capabilities (R-182)

Understand the whole project · implement new features · modify features · change design and colors
· review UX/UI · fix bugs · run tests · review architecture · coordinate specialized agents ·
update documentation · preview changes · support rollback.

## 3. Structure (planned files)

```
.claude/
├─ agents/      asta-studio (lead) + specialists
├─ skills/      reusable workflows (/time-manger-design, /change-feature, …)
├─ rules/       path-scoped coding rules (frontend, backend, security, testing, architecture)
└─ settings.json  real permission boundaries (deny secrets and user data; no bypass mode)
```

### 3.1 Agents (`.claude/agents/`)

| Agent | Model | Role | Edits code? |
|---|---|---|---|
| `asta-studio` | opus | Lead coordinator; main agent; delegates to the specialists below + `Explore` | Yes |
| `architect` | opus | Architecture reviews, ADRs, technology and license choices | Docs only (by instruction) |
| `ux-ui-designer` | sonnet (+ preloaded `time-manger-design` skill) | Design system guardian: tokens, colors, layout, typography, responsive, RTL, a11y | Yes (UI/tokens) |
| `frontend-engineer` | sonnet | React/TS/Vite/Tailwind/shadcn/FullCalendar implementation | Yes |
| `backend-engineer` | sonnet | FastAPI/Pydantic/SQLite/Alembic, domain, scheduling | Yes |
| `ai-engineer` | sonnet | AI providers, Ollama, production ASTA tools, memory, voice, evals | Yes |
| `integration-engineer` | sonnet | Source adapters, parsers, OAuth, ingestion | Yes |
| `mobile-engineer` | sonnet | Tauri/Android/sync evaluations; implementation only in Phases 15–17 | Yes (later) |
| `qa-reviewer` | sonnet | Runs tests, a11y/RTL/visual checks, verifies claims | **No** (no Edit/Write tools) |
| `security-reviewer` | opus | Security and privacy review | **No** (no Edit/Write tools) |

Delegation is restricted with `tools: Agent(architect, ux-ui-designer, …, Explore)` in
`asta-studio.md`. That restriction applies when ASTA Studio runs as the main agent
(`claude --agent asta-studio`). Specialists have no `Agent` tool, so they cannot spawn further agents.

### 3.2 Skills (`.claude/skills/`)

| Skill | Invocation | Purpose |
|---|---|---|
| `time-manger-design` | `/time-manger-design <change>` (also auto-loaded; preloaded into ux-ui-designer) | Approved design rules + design change workflow + `scripts/contrast.py` |
| `change-feature` | `/change-feature <description>` | 10-step feature workflow |
| `review-feature` | `/review-feature [branch]` | Review and verdict before merge |
| `local-ai-integration` | `/local-ai-integration <change>` | Models, runtimes, ASTA tools, prompts, memory |
| `add-integration` | `/add-integration <source>` | New information source adapter |
| `project-status` | `/project-status` | Evidence-based status report |
| `prepare-release` | `/prepare-release <version>` (owner only; `disable-model-invocation: true`) | Release checklist; stops for approval |

### 3.3 Rules (`.claude/rules/`)

| Rule | Loaded |
|---|---|
| `architecture.md` | Always |
| `security.md` | Always |
| `frontend.md` | When working in `apps/**` or `packages/**` |
| `backend.md` | When working in `backend/**` or `evals/**` |
| `testing.md` | When working on test files, `evals/**`, test configs |

### 3.4 Permission boundaries (`.claude/settings.json`)

- `disableBypassPermissionsMode: "disable"` — bypass-permissions mode cannot be used in this project.
- `defaultMode: "default"` — normal prompting.
- **Deny** reading secrets (`.env*`, keys, tokens, credentials), development data (`.data/`, backups,
  exports, uploads, recordings), databases (`*.db`, `*.sqlite*`), model weights (`*.gguf`, `*.safetensors`,
  `~/.ollama`), production app data (`~/AppData/Local/TimeManger`) and personal folders
  (`~/Documents`, `~/Desktop`, `~/Downloads`, `~/OneDrive`, `~/.ssh`, `~/.aws`). Deny force-push and recursive deletes.
- **Ask** before push, merge, rebase, tag, hard reset, clean, any package install and `ollama pull/rm`.
- **Allow** read-only git commands (status, diff, log, branch, show).
- **Known limit:** Claude Code documents that shell-command rules are not a complete security
  boundary (a shell command can still read a file a `Read` rule denies). Real protection for
  private data is to keep it outside the repository and the agent's working directories. Optional
  hardening: OS sandboxing (`sandbox.enabled`) or a PreToolUse hook, to be evaluated.
- Rules are project-wide. Claude Code cannot limit file paths per agent, so per-agent path limits
  (for example "architect edits docs only") are written instructions plus tool lists.

### 3.5 How to use

- **ASTA Studio as the main agent (CLI):** in this folder run `claude --agent asta-studio`.
  Optional default for every session in this project: add `"agent": "asta-studio"` to `.claude/settings.json`.
- **UX/UI designer directly:** in any Claude Code session here, ask
  "Use the ux-ui-designer agent to …" or type `@agent-ux-ui-designer …`. For design work through the
  full workflow use `/time-manger-design <change>`.
- New or edited agent files are detected automatically. If one does not appear, start a new session.

## 4. Workflow every agent follows

1. Understand the request. 2. Inspect relevant files. 3. Plan complex changes. 4. Work on an isolated
Git branch or worktree. 5. Implement. 6. Run applicable tests. 7. Review security and accessibility
when relevant. 8. Update documentation. 9. Report actual results. 10. Get approval before merging
or releasing.

## 5. Rollback

- Every change on its own branch; `main` only receives approved merges.
- Releases are tagged; rollback = revert commit(s) or redeploy the previous tag.
- Database changes always ship with Alembic migrations; downgrade scripts where feasible, and a
  backup before any migration on real data.

## 6. Preview

- `pnpm dev` (web) + backend dev server once Phase 1 exists; the built-in browser pane is used for
  previews and screenshots; Playwright for visual and accessibility checks.
