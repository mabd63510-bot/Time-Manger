# Session handoff — Time Manger

Read this first if you are a new Claude Code session continuing the work. Then read `CLAUDE.md`
and `docs/PROGRESS.md`. Act as ASTA Studio (`.claude/agents/asta-studio.md`).

## Owner instructions in force (2026-12-04)
- Owner is away (~8 h): **work without asking questions; save progress as commits** on the current
  feature branch.
- Still **do not** merge to `main`, push, install new external software or download AI models —
  list these as "needs approval" in the final report.
- When a decision is needed, take the documented recommendation and record it in `docs/PROGRESS.md`
  (or an ADR).
- The owner asked to check that every requirement in the Master Project Instructions fits:
  see `docs/REQUIREMENTS_TRACEABILITY.md` (being written by the architect agent).

## Branches
- `main` — Phase 0 docs only.
- `feature/phase-1-website` — Phase 1 website (verified, committed, awaiting merge approval).
- `feature/phase-2-backend` — **current branch**, created from Phase 1.

## Phase 2 status and remaining steps
Goal (owner's Phase 2 brief): real persistence — FastAPI + Pydantic + SQLite + Alembic; models for
profiles, tasks, time blocks, events, notes, documents, sources, inbox items, conversations,
memories, preferences, audit logs, sync records; task CRUD + delete confirm + priorities, deadlines,
completion, cancellation, recurrence, subtasks, estimates, history; deterministic transitions;
calendar persistence with drag-and-drop, multiple sessions, conflicts, availability, timezones;
notes create/edit/organize/search/delete; local-only security; tests incl. restarts, timezones,
colors reflecting real states, works without AI. No AI features. Stop after calendar, tasks, notes work.

1. [in progress] `backend/` built by backend-engineer (resumed after a stall). Verify with
   `uv run ruff check .`, `uv run ruff format --check .`, `uv run pytest` in `backend/`, review code,
   then commit `backend/`.
   **Done:** backend committed (95782e7), 112 tests verified, live smoke test OK.
   **Security review (2026-12-04): APPROVE WITH FIXES** — backend-engineer is applying: data dir moved
   to `%LOCALAPPDATA%\TimeManger` with user-only ACL; proxy contract rewritten (proxy injects only
   Authorization, forwards Origin unchanged, rejects foreign Host/Origin/Sec-Fetch-Site, xfwd +
   backend X-Forwarded-Host check); recurrence overflow/DoS bounds; audit free-text redaction +
   secure_delete; WebSocket rejection; no env remote-bind flag; hidden SQL params; session PATCH
   limits; offset bounds. Verify with pytest, then commit.
2. [in progress] frontend-engineer (told about the corrected proxy contract): Vite proxy `/api` → 127.0.0.1:8000 injecting the token from
   `.data/session-token` + `X-Time-Manger-Client: web`; replace demo data for Tasks, Calendar, Notes,
   Dashboard with the API; persistent drag-and-drop; delete confirmations; status colors from real
   states; keep other screens demo-labeled. Tests + Playwright with backend running.
3. [todo] qa-reviewer + security-reviewer reviews; fix findings.
4. [todo] Fix gaps from the traceability audit that belong to Phases 1–2.
5. [todo] Update `docs/PROGRESS.md`, `CHANGELOG.md`, launch instructions (backend + web); commit.

## Environment
Node 26.14.0, pnpm 12.25.1, uv 0.13.12, Python 3.13.18 (uv-managed), Playwright Chromium installed.
In PowerShell refresh PATH first:
`$env:Path = [Environment]::GetEnvironmentVariable('Path','Machine') + ';' + [Environment]::GetEnvironmentVariable('Path','User')`
