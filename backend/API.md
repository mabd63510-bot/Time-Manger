# Time Manger local API (v1)

Base URL `http://127.0.0.1:8000/api/v1`. JSON only. Source of truth for schemas: the Pydantic models
in `app/api/schemas.py` (OpenAPI via `create_app().openapi()`).

## Authentication and request guards

Every request must satisfy, in this order:

1. `Host` is `127.0.0.1:<port>` or `localhost:<port>`, else **400** `invalid_host` (DNS rebinding).
2. `Origin`, if present, is in `TM_ALLOWED_ORIGINS` (default `http://127.0.0.1:5173`,
   `http://localhost:5173`), else **403** `origin_not_allowed`. CORS headers are sent only for those.
3. Body at most 1 MB, else **413** `payload_too_large`.
4. Except `GET /health`: header `Authorization: Bearer <token>`, else **401** `unauthorized`.
5. Except `GET /health`: header `X-Time-Manger-Client: web`, else **403** `client_header_required`.

The token is generated at each backend start and written only to `<TM_DATA_DIR>/session-token`
(default `<repo>/.data/session-token`). It is never returned by the API or logged.

### What the Vite dev proxy must do

The browser must never hold or read the token file; the dev server does:

- Proxy `/api` to `http://127.0.0.1:8000` (do not rewrite the path).
- On each request, read `<repo>/.data/session-token` (re-read when it changes or on a 401, since it
  changes at every backend restart) and set `Authorization: Bearer <token>`.
- Set `X-Time-Manger-Client: web`.
- Keep `Origin` as `http://127.0.0.1:5173` or `http://localhost:5173` (the default browser value) and
  make the upstream `Host` `127.0.0.1:8000` (`changeOrigin: true`).
- Never expose the token to client code (no `define`, no HTML injection, no response header).
- Same-origin requests through the proxy need no CORS; direct cross-origin calls are only possible
  from the allowed origins and need the headers above (so a browser sends a preflight).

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
