# Time Manger — Progress

Only verified facts. No feature is reported as done unless it exists and was tested.

## Current phase: 0 — Documentation and architecture

| Item | Status | Evidence |
|---|---|---|
| Project folder inspected | Done | `D:\Projects\Time Manger` was empty (2026-12-02) |
| Environment and hardware inspected | Done | See `docs/DEPENDENCIES.md` §1 and `docs/AI_MODELS.md` §2 |
| Documentation set | Done | `CLAUDE.md`, `README.md`, `CHANGELOG.md`, `docs/*.md` |
| ADR directory | Done | `docs/adr/` |
| `.gitignore` | Done | Root `.gitignore` |
| Design token contrast check | Done | Computed ratios in `docs/DESIGN_SYSTEM.md` §3.4 |
| Git repository | **Not started** | `git init` awaits approval |
| Dependencies | **Not installed** | By design in Phase 0 |
| Application code | **None** | By design in Phase 0 |
| Model benchmarks | **Not run** | Planned in Phase 7a |
| ASTA Studio agents (10), skills (7), rules (5) | Done (files) | `.claude/agents`, `.claude/skills`, `.claude/rules`; roster in `docs/DEVELOPMENT_AGENTS.md` §3 |
| Agent/skill format validation | Done | `claude plugin validate` (Claude Code 2.1.181) on a temporary plugin copy: all 10 agents and 7 skills pass; a deliberately broken agent and skill were correctly rejected |
| Permission boundaries | Done, partly verified | `.claude/settings.json`; verified live: reading `.env` is denied, a recursive `Remove-Item` was denied |
| Test delegation ASTA Studio → specialist | **Not verified** | The desktop session did not load project agents ("Agent type not found"); headless `claude --agent asta-studio -p` failed with "Not logged in". Needs a fresh session (see DEVELOPMENT_AGENTS §3.5) |

## Open decisions (need owner input)

| ID | Decision | Recommendation |
|---|---|---|
| D-1 | Business logic location for Android (ADR-0011) | Decide before Phase 4; leaning TypeScript core for shared logic or Android thin client |
| D-2 | Secondary text on beige fails AA (4.33:1) | Darken secondary text slightly |
| D-3 | ASTA button position in RTL | Keep bottom-right as specified |
| D-4 | Proposed tokens: in-progress bg, canceled bg, strong border | Approve values in DESIGN_SYSTEM §3 |
| D-5 | Encryption at rest | Decide before Windows release |
| D-6 | Python version (3.11 present vs 3.12+) | uv-managed 3.12 |
| D-7 | Local TTS for Hebrew/Arabic | Start with OS voices |
| D-8 | Primary audience (students vs general) | Owner to decide |
| D-9 | Optional user-supplied cloud AI provider | Owner to decide |
| D-10 | Monetization model | Owner to decide |

## Next step

Phase 1 — Foundation (see `docs/ROADMAP.md`), after the owner approves the docs, `git init`
and the installation of Node.js LTS, pnpm and uv.
