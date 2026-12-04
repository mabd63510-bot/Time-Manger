# Time Manger local API (v1)

Base URL `http://127.0.0.1:8000/api/v1`. JSON only. Source of truth for schemas: the Pydantic models
in `app/api/schemas.py` (OpenAPI via `create_app().openapi()`).

## Authentication and request guards

Every request must satisfy, in this order:

1. WebSocket upgrades are refused (close code 1008); the API is plain HTTP only.
2. `Host` is `127.0.0.1:<port>` or `localhost:<port>`, else **400** `invalid_host` (DNS rebinding).
3. `X-Forwarded-Host`, if present, has every value in `TM_ALLOWED_FORWARDED_HOSTS` (default
   `127.0.0.1:5173,localhost:5173`), else **400** `invalid_forwarded_host`.
4. `Origin`, if present, is in `TM_ALLOWED_ORIGINS` (default `http://127.0.0.1:5173`,
   `http://localhost:5173`), else **403** `origin_not_allowed`. CORS headers are sent only for those.
5. Body at most 1 MB, else **413** `payload_too_large`.
6. Except `GET /health`: header `Authorization: Bearer <token>`, else **401** `unauthorized`.
7. Except `GET /health`: header `X-Time-Manger-Client: web`, else **403** `client_header_required`.

The token is generated at each backend start and written only to `<data dir>/session-token`
(owner-only: mode 0600 on POSIX, protected ACL on Windows). It is never returned by the API or logged
(log output passes a redaction filter for bearer tokens).

### Data directory

Default: `%LOCALAPPDATA%\TimeManger` (Windows), `~/Library/Application Support/TimeManger` (macOS),
`$XDG_DATA_HOME/TimeManger` or `~/.local/share/TimeManger` (Linux); override with `TM_DATA_DIR`.
At startup the directory is restricted to the current user (and SYSTEM on Windows: inheritance
removed, only those two principals) and verified; the backend refuses to start if any other principal
keeps access (`TM_ENFORCE_ACL=false` exists for tests only).

### What the Vite dev proxy must do

The browser never holds the token file; the dev server reads it. The proxy is a credential-injecting
hop, so it must not become a confused deputy for other websites:

- Proxy `/api` to `http://127.0.0.1:8000` (do not rewrite the path) with `xfwd: true` so
  `X-Forwarded-Host` is set (the backend checks it against `TM_ALLOWED_FORWARDED_HOSTS`).
- **Reject** (do not forward) any request whose `Host` is not `127.0.0.1:5173` or `localhost:5173`,
  whose `Origin` (if present) is not `http://127.0.0.1:5173` or `http://localhost:5173`, or whose
  `Sec-Fetch-Site` header is present and is not `same-origin`.
- Inject **only** `Authorization: Bearer <token>`, read from `<data dir>/session-token` (re-read when
  the file changes or on a 401; it changes at every backend restart).
- Do **not** inject `X-Time-Manger-Client`. The web client code adds it itself, so a request that did
  not come from the app's own code never carries it.
- Forward `Origin` unchanged. Make the upstream `Host` `127.0.0.1:8000` (`changeOrigin: true`).
- Never expose the token to client code (no `define`, no HTML injection, no response header).
- Direct cross-origin browser calls are only possible from the allowed origins and need both headers
  (so a browser sends a preflight).

## Conventions

- Datetimes: ISO 8601 with offset or `Z`. **Naive datetimes are rejected (422).** Responses are UTC
  (`...Z`). In query strings encode `+` as `%2B` or use `Z`.
- Ids are UUID strings. Lists: `limit`/`offset`.
- Deletes need `?confirm=true`, else **400** `confirmation_required`. All state changes are audited.
- Error body: `{"error": {"code": "...", "message": "...", "details": ...}}`.
  Codes: `validation_error` 422 (details: `loc`, `msg`, `type` only; input is never echoed),
  `not_found` 404, `invalid_transition` 409, `schedule_conflict` 409, `task_has_subtasks` 409,
  `task_not_schedulable` 409, `confirmation_required` 400, `invalid_recurrence` 422,
  `unauthorized` 401, `invalid_host` 400, `origin_not_allowed` 403, `payload_too_large` 413.

## Status values

- Task `status`: `pending`, `in_progress`, `completed`, `missed`, `canceled`. `kind`: `task|assignment`.
  `priority`: `low|medium|high|urgent`.
- Work session `status`: `planned`, `in_progress`, `completed`, `missed`, `canceled`.
- `missed` is system-derived (task: `deadline_at` passed and not completed/canceled; session:
  `end_at` passed and not completed/canceled). A missed session never changes its task.
- Calendar item `status`: task status for `deadline` items, session status for `work_session`,
  `scheduled` for `event`.

### Task transitions (`POST /tasks/{id}/transition {"to": ...}`)

| From | Allowed `to` |
|---|---|
| pending | in_progress, completed, canceled |
| in_progress | pending, completed, canceled |
| completed | pending (reopen) |
| canceled | pending (restore) |
| missed | completed (late), canceled, pending (only if `deadline_at` is in the future) |

Nothing can be transitioned *to* `missed` (system only: pending/in_progress to missed). Anything else
returns 409 `invalid_transition` with `details.allowed`. Reopening/restoring a task whose deadline
already passed makes it `missed` again at once.

Work-session transitions (`POST /work-sessions/{id}/transition`): planned to in_progress, completed,
canceled; in_progress to planned, completed, canceled; completed or canceled to planned; missed to
completed, canceled, or planned (only if `end_at` is in the future). Starting a session moves a
pending task to in_progress; completing a session never completes the task.

## Endpoints

| Method and path | Notes |
|---|---|
| `GET /health` | No auth. `{status, version, ai:"not_connected", database}` |
| `GET/POST /tasks`, `GET/PATCH/DELETE /tasks/{id}` | Filters: `status, priority, category, parent_id, due_start, due_end`. `PATCH` cannot change status. `DELETE ?confirm=true[&subtasks=delete\|detach]` (required if subtasks exist) |
| `POST /tasks/{id}/transition` | Returns `{task, next_task}`; `next_task` is set when completing a recurring task |
| `GET /tasks/{id}/history` | Field changes with `actor` and `at` |
| `GET/POST /tasks/{id}/subtasks` | One nesting level |
| `GET/POST /work-sessions`, `GET/PATCH/DELETE /work-sessions/{id}`, `POST .../transition` | `GET` filters `start,end,task_id,status` |
| `GET/POST /events`, `GET/PATCH/DELETE /events/{id}` | Master records |
| `GET /events/occurrences?start&end` | Recurrences expanded in the event's time zone (DST-correct) |
| `GET /calendar?start&end` | `{items:[{kind: event\|work_session\|deadline, status, ...}], conflicts:[{a,b}]}`; range at most 366 days |
| `GET /availability?start&end&slot_minutes=15\|30\|60` | Free grid slots inside work hours minus events and sessions |
| `POST /availability/find` | `{duration_minutes,start,end,slot_minutes?,limit?}` returns `{status:"ok",candidates}` or `{status:"impossible",impossible:{requested_minutes,available_minutes,longest_block_minutes,shortfall_minutes,reasons}}` |
| `GET/POST /notes`, `GET/PATCH/DELETE /notes/{id}` | `GET ?q=` FTS5 prefix search (Hebrew works); filters `folder, tag, pinned`; list returns `excerpt`, not body |
| `GET /notes/folders`, `GET /notes/tags` | `[{name,count}]` |
| `GET/PATCH /preferences` | `timezone` (IANA), `locale` en/he/ar, `week_start`, `default_slot_minutes`, `work_start/work_end` (HH:MM), `work_days` (1=Mon..7=Sun), `buffer_minutes` |
| `GET/PATCH /profile` | `display_name` |
| `GET /documents /sources /inbox /memories /conversations` | Read-only, empty in Phase 2: `{items,total}` |
| `GET /audit` | Filters `entity, entity_id, actor`; newest first |

### Scheduling and conflicts

- Creating or moving a work session or a fixed, timed event that overlaps a fixed event or another
  (non-canceled) work session returns **409** `schedule_conflict` with
  `details.conflicts[] = {kind,id,title,start_at,end_at,is_fixed}`. Resend with `"allow_conflict": true`
  after the user confirms. Fixed events are never moved or altered by the system.
- All-day events and flexible (`is_fixed:false`) events never raise conflicts. All-day events do
  not block availability; flexible timed events do.

### Recurrence

RRULE (RFC 5545) strings, validated by parsing; `DAILY/WEEKLY/MONTHLY/YEARLY` only. Computed in the
item's `timezone` (default: user's preference) and stored in UTC. Recurring tasks need `deadline_at`,
reject `COUNT` (use `UNTIL`), and spawn the next occurrence when completed. Per-occurrence exceptions
(EXDATE, edited single instances) are not supported yet.

## Audit log and deletion

- Every state change by a user, system (missed derivation) or later ASTA/adapter writes an `audit_logs`
  row (`actor, action, entity, entity_id, before, after`) and a `sync_records` change-log row.
- Free-text fields (title, description, location, display name, note folder, tags, note body) are
  never stored in the audit log; they appear as `{"chars": n, "sha256": "<12 hex>"}`. Ids, enums,
  timestamps and numbers are stored as-is. Task history (`/tasks/{id}/history`) keeps field values and
  is deleted with the task.
- Retention: the audit log is append-only for the application, has no automatic expiry, and is removed
  only when the workspace is deleted (later phase). Deleting an item keeps its audit rows (without text).
- Deleting a task audits each cascaded work session individually. SQLite runs with
  `secure_delete=ON` and a `wal_checkpoint(TRUNCATE)` follows every delete so removed text does not
  linger in the database file or WAL.

## Limits

Datetimes must be within 1970-01-01 and 2200-01-01. Recurrence rules: `UNTIL` is clamped to 2200,
`COUNT` at most 10000, and a rule must produce an occurrence within 10 years of its start. `limit`
at most 500 (200 for notes); `offset` at most 1,000,000.
