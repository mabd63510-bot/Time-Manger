---
paths:
  - "backend/**/*"
  - "evals/**/*"
---

# Backend rules (Python, FastAPI, Pydantic, SQLAlchemy, SQLite, Alembic)

- Python type hints everywhere; Ruff for lint/format; mypy or pyright clean.
- Layers: `api/` (thin routers) → `services/` (use cases, transactions, audit) → `domain/`
  (pure rules, no I/O) and `scheduling/` (pure, deterministic). No AI calls in `domain/` or `scheduling/`.
- Pydantic models are the API contract source; regenerate the TypeScript client after changes.
- Every schema change ships with an Alembic migration and a migration test.
- Task states: `pending`, `in_progress`, `completed`, `missed`, `canceled`. Work sessions have their
  own states. A missed session never changes the task status by itself.
- Scheduling never moves or overwrites fixed events; infeasible requests return a structured report.
- Store times in UTC with the user's IANA time zone; test DST transitions.
- The server binds to 127.0.0.1 only and requires the session token.
- Credentials go to the OS keychain (`keyring`); never to SQLite, files or logs.
- Write audit log entries for every state change by user, ASTA, adapter or system.
- Imported content is untrusted: validate, size-limit and never interpret it as instructions.
- No AGPL/GPL runtime dependencies without an approved review (`docs/DEPENDENCIES.md`).
