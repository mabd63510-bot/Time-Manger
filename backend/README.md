# Time Manger backend (Phase 2)

Local FastAPI + SQLite service. No AI is required or connected in this phase
(`/api/v1/health` reports `"ai": "not_connected"`).

## Run

From `backend/` (uv-managed Python 3.13):

```
uv run python run.py
```

- Binds to `127.0.0.1:8000` only. Any other `TM_HOST` is refused at startup.
- Data lives in `TM_DATA_DIR` (default: per-user app data dir, see `API.md`; never inside the repo): `time-manger.db` (SQLite, WAL,
  foreign keys on) and `session-token` (a new random token is written at every start).
- Migrations (`alembic`, `app/migrations`) are applied automatically at startup, followed by a sweep
  that marks overdue tasks and work sessions as missed.
- API reference: `API.md`. The HTTP docs routes are disabled; export OpenAPI from the app object
  (`app.openapi()`) for generating the TypeScript client.

## Settings (environment, prefix `TM_`)

| Variable | Default | Meaning |
|---|---|---|
| `TM_DATA_DIR` | ``%LOCALAPPDATA%\TimeManger`` (Windows) | Database and token location; restricted to the current user |
| `TM_ALLOWED_FORWARDED_HOSTS` | `127.0.0.1:5173,localhost:5173` | Accepted `X-Forwarded-Host` values |
| `TM_PORT` | `8000` | Port (Host header check follows it) |
| `TM_ALLOWED_ORIGINS` | `http://127.0.0.1:5173,http://localhost:5173` | CORS and Origin allow-list |
| `TM_MAX_BODY_BYTES` | `1000000` | Request body limit |

No `.env` file is read.

## Develop

```
uv run ruff check .
uv run ruff format --check .
uv run pytest
```

Tests use a temporary data directory and a frozen clock; no network is used.

New schema change: edit `app/db/models.py`, then add an Alembic revision under
`app/migrations/versions/` (autogenerate against a scratch database and review it); the migration
test compares the migrated schema with the models.
