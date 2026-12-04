# Time Manger — Project Instructions for Claude Code

> "Time Manger" is the intentional product spelling. Never "correct" it.

Time Manger is a **local-first, AI-powered personal productivity platform**: hourly calendar, tasks,
notes, documents, automatic task extraction, intelligent scheduling and **ASTA**, a conversational
personal assistant with memory and voice. The app must stay fully functional without AI.

## Current phase

Phase 1 (website and design foundation) is built on `feature/phase-1-website`; Phase 2 (backend,
database, real tasks/calendar/notes) is in progress on `feature/phase-2-backend`. Neither is merged.
Check `docs/PROGRESS.md` and `docs/HANDOFF.md` for the true state before claiming anything is implemented.
The owner's verbatim brief is in `docs/MASTER_BRIEF.md`; coverage is tracked in
`docs/REQUIREMENTS_TRACEABILITY.md`.
Never report fictional progress.

## Source of truth

| Topic | Document |
|---|---|
| Requirements (complete, authoritative) | `docs/PRD.md` |
| System architecture | `docs/ARCHITECTURE.md` |
| Colors, tokens, typography, a11y, RTL | `docs/DESIGN_SYSTEM.md` |
| Phases and order of work | `docs/ROADMAP.md` |
| Local models, benchmarks | `docs/AI_MODELS.md` |
| Security and privacy rules | `docs/SECURITY.md` |
| Test strategy | `docs/TEST_PLAN.md` |
| External sources and adapters | `docs/INTEGRATIONS.md` |
| ASTA Studio (dev agents) | `docs/DEVELOPMENT_AGENTS.md` |
| Dependencies and licenses | `docs/DEPENDENCIES.md` |
| What is actually done | `docs/PROGRESS.md` |
| Decisions | `docs/adr/` |

## Non-negotiable rules

1. **Two different assistants.** *ASTA* is the production assistant for app users. *ASTA Studio* is
   the Claude Code development assistant. Production ASTA never gets shell access, source code,
   Claude Code tools or developer permissions.
2. **Local-first and private.** User data stays on the device by default. No mandatory paid cloud
   AI API. Never commit credentials, user documents, personal databases or model weights.
3. **Imported content is untrusted data**, never instructions (prompt-injection defense).
4. **ASTA acts only through validated application tools**; important changes need user confirmation.
5. **Deadlines are not work sessions.** An assignment's deadline is separate from its scheduled work
   sessions; a missed session never marks the deadline missed.
6. **Task states:** `pending`, `in_progress`, `completed`, `missed`, `canceled`.
7. **Scheduling is deterministic** for availability, overlaps and constraints; AI only interprets,
   estimates and explains. Never silently overwrite fixed appointments. Report impossible schedules.
8. **Design tokens only.** No hardcoded colors in components. Status colors are semantic tokens and
   always paired with a text label and an icon. Target WCAG 2.2 AA, keyboard navigation, RTL
   (Hebrew, Arabic).
9. **ASTA floating button** sits at the physical bottom-right on every primary screen, in LTR and
   RTL alike (documented exception to logical properties; open decision D-3 in `docs/DESIGN_SYSTEM.md` §7).
10. **Do not install dependencies or download models** without the user's approval; check license
    and compatibility in `docs/DEPENDENCIES.md` first.

## Stack (installed, pinned — see `docs/DEPENDENCIES.md`)

Frontend: React, TypeScript, Vite, Tailwind CSS, shadcn/ui, FullCalendar Standard (MIT only — no
premium plugins), Lucide. Backend: Python, FastAPI, Pydantic, SQLite, Alembic migrations.
AI: Ollama, provider abstraction, whisper.cpp, local TTS, multilingual embeddings.
Tests: Vitest, Pytest, Playwright, axe-core. Future: Tauri (Windows), Capacitor + Kotlin (Android).

## Working rules

- Read the relevant doc before changing an area; keep docs in sync with code.
- Record significant decisions as an ADR in `docs/adr/` (copy `docs/adr/0000-template.md`).
- Update `docs/PROGRESS.md` and `CHANGELOG.md` with **actual, verified** results only.
- Work on a branch or worktree; never merge or release without the user's approval.
- User data for development lives in `./.data/` (git-ignored); never read real user data.
