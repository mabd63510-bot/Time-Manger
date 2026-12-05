# Time Manger backend

Local FastAPI + SQLite service. AI is optional and off by default (`/api/v1/health` reports
`"ai": "not_connected"` until `TM_AI_PROVIDER=ollama` is set); see `API.md` "ASTA and voice".

## Run

From `backend/` (uv-managed Python 3.13):

```
uv run python run.py
```

- Binds to `127.0.0.1:8000` only. Any other `TM_HOST` is refused at startup.
- Data lives in `TM_DATA_DIR` (default: per-user app data dir, see `API.md`; never inside the repo): `time-manger.db` (SQLite, WAL,
  foreign keys on), `session-token` (a new random token is written at every start) and `backups/`
  (created on the first backup: `POST /api/v1/data/backups`).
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
| `TM_MAX_BODY_BYTES` | `1000000` | Request body limit (every endpoint except file upload) |
| `TM_MAX_UPLOAD_BYTES` | `20971520` (20 MB) | Body limit of `POST /imports/files` only |
| `TM_IMPORT_TIMEOUT_SECONDS` | `30` | Time limit for parsing one import (checked between pages/rows) |
| `TM_IMPORT_MAX_PAGES` | `300` | PDF pages, slides or sheets read per import (more are cut, flagged `truncated`) |
| `TM_IMPORT_MAX_CHARS` | `2000000` | Extracted characters kept per import |
| `TM_IMPORT_MAX_EVENTS` | `2000` | Events read from one `.ics` file |
| `TM_AI_PROVIDER` | `none` | `none` or `ollama` (127.0.0.1 only); more `TM_AI_*` and `TM_STT_*` settings in `API.md` |
| `TM_AI_AUTO_EXTRACT` | `false` | Run ASTA extraction in the background after every import |

No `.env` file is read.

## Develop

```
uv run ruff check .
uv run ruff format --check .
uv run pytest
```

Tests use a temporary data directory and a frozen clock; no network is used.

Libraries used by the importers (owner-approved, pinned in `pyproject.toml`): pypdf, python-docx,
openpyxl, python-pptx, icalendar, lxml (PyMuPDF is deliberately not used). Tests generate every sample
file in memory; no real document is read. `ruff` and `pytest` cover the whole `backend/` tree, which
includes the separately owned `app/ai` package.

Migrations run with SQLite foreign keys switched off and a `foreign_key_check` before commit
(`app/db/session.py`), because rebuilding a table with enforcement on would cascade-delete child rows.
Use `run_migrations`/`run_downgrade` (not the bare `alembic` CLI) so that protection applies.

New schema change: edit `app/db/models.py`, then add an Alembic revision under
`app/migrations/versions/` (autogenerate against a scratch database and review it); the migration
test compares the migrated schema with the models.
