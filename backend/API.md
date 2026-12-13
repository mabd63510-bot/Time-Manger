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
  `unauthorized` 401, `invalid_host` 400, `origin_not_allowed` 403, `payload_too_large` 413,
  `category_exists` 409, `invalid_reminder_state` 409, `inbox_already_resolved` 409,
  `inbox_needs_classification` 409, `unsupported_file_type` 415, `file_type_mismatch` 415,
  `unsupported_encoding` 415, `archive_too_large` 413, `parse_failed` 422, `import_timeout` 422,
  `empty_input` 422, `encrypted_file` 422, `schema_version_mismatch` 409, `backup_corrupt` 409,
  `backup_failed` 409, `restore_failed` 409, `ai_off` 409, `ai_unavailable` 503,
  `extraction_in_progress` 409, `import_not_finished` 409, `stt_off` 409, `stt_not_installed` 503,
  `stt_busy` 429, `stt_timeout` 504, `stt_failed` 502, `invalid_audio` 415,
  `unsupported_audio_format` 415, `unsupported_media_type` 415, `audio_too_large` 413,
  `audio_too_long` 422, `unsupported_language` 422, `import_busy` 429, `import_rate_limited` 429,
  `import_resource_limit` 422, `backup_schema_mismatch` 409.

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
| `GET /health` | No auth. `{status, version, ai, database}`; `ai` is static, from configuration only: `not_connected` (AI off, the default) or `connected` (a provider is configured). It never probes Ollama; the live state is in the authenticated `GET /ai/status` |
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
| `GET/POST /notes`, `GET/PATCH/DELETE /notes/{id}` | `GET ?q=` FTS5 prefix search (Hebrew works); filters `folder, tag, pinned`; list returns `excerpt`, not body. `source_item_id` (read-only) is set on notes created by approving an AI Inbox item: that text is imported, untrusted data |
| `GET /notes/folders`, `GET /notes/tags` | `[{name,count}]` |
| `GET/PATCH /preferences` | `timezone` (IANA), `locale` en/he/ar, `week_start`, `default_slot_minutes`, `work_start/work_end` (HH:MM), `work_days` (1=Mon..7=Sun), `buffer_minutes` |
| `GET/PATCH /profile` | `display_name` |
| `GET /sources /memories /conversations` | Read-only lists `{items,total}` of the legacy tables (ASTA's memory is under `/ai/memories`) |
| `GET /audit` | Filters `entity, entity_id, actor, action, since, until`; newest first |
| `GET /analytics/summary?range=day\|week&date=` | See "Analytics" |
| Categories, reminders, suggestions, imports, documents, inbox, data | See the sections below |
| `/ai/*` (ASTA), `POST /inbox/extract/{job_id}`, `POST /ai/transcribe` | See "ASTA and voice" |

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

## Categories and reminders

- `GET/POST /categories`, `GET/PATCH/DELETE /categories/{id}` (`?confirm=true`). A category has `name`
  (unique, case-insensitive), `color_token` and optional `icon`. **`color_token` is a semantic token
  name, never a color value:** `category-1` ... `category-8` (omitted on create: the next unused one).
  The frontend/design system maps each token to a theme-aware color and always shows the name too.
- Tasks and events accept `category_id`. The legacy `category` text stays in sync (it mirrors the
  category name; a bare `category` string that matches an existing category by name is linked
  automatically, otherwise it remains a plain label). Renaming a category updates the mirrored text;
  deleting one unassigns its tasks and events. `GET /tasks?category_id=` filters.
- Reminders attach to `target_type` = `task`, `work_session`, `event` or `deadline` (`target_id` is the
  task id for `task` and `deadline`). Give exactly one of `offset_minutes` (minutes **before** the anchor:
  the task's `deadline_at` for `task`/`deadline`, the start for `work_session`/`event`) or an absolute
  `remind_at`. A relative reminder needs the anchor to exist (a task without a deadline gives 422).
- `GET /reminders` (filters `target_type,target_id,status`), `POST`, `GET/PATCH/DELETE /reminders/{id}`,
  `POST /reminders/{id}/dismiss`, `POST /reminders/{id}/snooze {minutes | until}`. `status` is
  `active | snoozed | dismissed`; `PATCH` re-arms a reminder.
- `GET /reminders/due?until=` (default now) computes deterministically which reminders fire at or before
  `until`, oldest first, with `due_at` and the item `title`. Not due: dismissed, snoozed until later,
  items completed/canceled, and reminders whose item or anchor is gone (deleting an item deletes its
  reminders). A dismissed reminder on a **recurring event** rolls forward to the next occurrence.
  Candidates are filtered in SQL and their targets loaded in batches (a constant number of queries);
  at most 20 reminders per item are considered, and the response has `truncated: true` when any cap
  (20 per item, `limit`, 5000-row scan) hid a reminder.

## Tasks linked to events ("Get ready" checklist)

- A task can link to the event it gets you ready for: `event_id`, plus `event_occurrence_start` for a
  repeating event (required there, and it must be a real occurrence; `null` for a single event). An event
  can have many tasks. `PATCH /tasks/{id} {"event_id": null}` unlinks (with history). `GET /tasks?event_id=`
  filters. `TaskOut.event` summarizes the linked occurrence (title, start/end, status, category).
- `event_reminder_minutes` on create/update sets (or with `null` removes) one reminder of type
  `linked_event`: that many minutes before the linked occurrence starts, silent once the task is done or
  canceled, or when the event is canceled.
- `GET /calendar` events and `GET /events/occurrences` carry `linked_total` / `linked_done` for each
  occurrence (canceled tasks don't count). A linked task is done during its event, so `GET /calendar`
  has no deadline item for it and no item for its work sessions that lie inside the linked occurrence;
  sessions at other times stay (with the task's `event_id`). See ADR 0018.
- `PATCH /events/{id}` takes `linked_tasks`: `move` (shift open tasks' deadlines by the start change; a
  missed task whose new deadline is in the future becomes pending), `keep`, `unlink`, or `cancel` (with
  `status: canceled`: cancel open tasks too). Moving a repeating series always moves its tasks'
  occurrence starts. `DELETE /events/{id}?linked_tasks=keep|cancel` unlinks its tasks (never deletes
  them) and with `cancel` also cancels the open ones.
- Preferences: `link_deadline_before_event` + `link_deadline_anchor` (`end`, the default: due when the
  event ends; or `start`) + `link_deadline_minutes` (counted back from that point, default 0), `link_remind` +
  `link_remind_minutes`, `link_take_category`. They are the defaults the web app applies when you link,
  and what approval applies to an AI Inbox task that carries `event_id` (only for fields still empty).
- AI Inbox task proposals may carry `event_id` (and `event_occurrence_start`): when a proposal clearly
  names one of your events in the next 21 days, it is linked (`evidence.event_link = "guessed"`). Edit the
  payload with `event_id: null` to unlink before approving; an event deleted meanwhile is dropped.

## Scheduling suggestions (proposals only)

`POST /schedule/suggestions` `{task_id, remaining_minutes?, start?, end?, min_session_minutes=30,
max_session_minutes=120, buffer_minutes?, slot_minutes?, preferred_time_of_day?, horizon_days=14}`.

- The engine (`app/scheduling/suggest.py`, no AI) fills free time only: working hours minus fixed and
  flexible events and all non-canceled sessions, padded by the buffer, on the slot grid; never in the
  past and never after the task deadline (or `end`). Without a deadline it searches `horizon_days`.
- `remaining_minutes` defaults to `estimated_minutes` minus completed and still-upcoming sessions of the
  task (`already_planned_minutes`). A task with neither gives 422.
- A preferred time of day (`morning` 05-12, `afternoon` 12-17, `evening` 17-23 local; default from
  `PATCH /preferences {preferred_time_of_day}`, `any` if unset) is filled first, then the rest, each
  earliest-first. Sessions are at most `max_session_minutes`; a session shorter than the minimum only
  appears as the last remainder of the estimate. Sessions of one task keep the buffer between them.
- Response: `status` `complete | partial | infeasible | nothing_to_schedule`, `proposals[]`
  `{start_at,end_at,minutes}` and, if anything is missing, `infeasibility`
  `{requested_minutes,proposed_minutes,shortfall_minutes,available_minutes,longest_block_minutes,reasons[]}`
  (`no_time_before_deadline`, `no_work_hours_in_range`, `no_free_time_in_range`,
  `free_blocks_shorter_than_min_session`, `insufficient_free_time`,
  `search_window_limited_no_deadline`). Time is never invented; nothing is created.
- `POST /schedule/suggestions/confirm` `{task_id, sessions:[{start_at,end_at}]}` (1-50) creates the chosen
  sessions all-or-none after re-checking them against current data: not in the past, not after the
  deadline, not overlapping each other, and never over a fixed event or session (409 `schedule_conflict`,
  no override). Each created session is audited with `origin: suggestion`.

## Imports, documents and the AI Inbox

Imported content is untrusted data: it is stored, searchable and reviewable, never executed or obeyed.

- `GET /imports/adapters` lists source kinds, capabilities, extensions and `max_upload_bytes`:
  `manual`, `pasted_text`, `text_file` (.txt .md .markdown), `pdf` (pypdf, no OCR, encrypted refused),
  `docx`, `xlsx` (read-only, cached values), `pptx`, `ics`.
- `POST /imports/text {kind: manual|pasted_text, title?, text}` and
  `POST /imports/files` (**raw request body**, `Content-Type: application/octet-stream`; there is no
  multipart parser). The file name goes in the **`X-Filename` header, percent-encoded UTF-8** (for
  example `X-Filename: %D7%A7%D7%95%D7%91%D7%A5.txt`); invalid encoding or a missing name is 422. The
  `?filename=` query parameter still works for one release but is **deprecated** (URLs end up in logs
  and history); the header wins if both are sent. The name is only a display label and extension hint:
  it is sanitized and never used as a path, and the uploaded file itself is not stored (only extracted
  text). Imports are limited to `TM_IMPORT_RATE_PER_MINUTE` per rolling minute (429
  `import_rate_limited`) and binary imports run one at a time (429 `import_busy` if the wait exceeds the
  import time limit).
- Upload checks: extension allow-list, magic bytes and structure (PDF header, OOXML zip with the
  expected parts, iCalendar header, UTF-8/UTF-16 text), zip-bomb guards (entry count, 50 MB expanded in
  total, 25 MB per part, compression ratio), size limit `TM_MAX_UPLOAD_BYTES` (default 20 MB; the 1 MB
  body limit still applies to every other endpoint), then parsing with page/sheet/slide, character and
  time limits (`TM_IMPORT_MAX_PAGES`, `TM_IMPORT_MAX_CHARS`, `TM_IMPORT_TIMEOUT_SECONDS`). PDF, DOCX,
  XLSX, PPTX and ICS are parsed in a **child process** that is killed at the wall-clock limit and capped
  at `TM_IMPORT_MEMORY_LIMIT_MB` (Windows Job Object / POSIX `RLIMIT_AS`); text stays in-process.
  Truncation sets `documents.truncated` and a warning; a timeout (`import_timeout`), a memory or crash
  kill (`import_resource_limit`) or an unreadable file fails the job (422 with `error.details.job_id`).
  Jobs left `processing` by a crash are marked `failed` (`error_code: interrupted`, audited as actor
  `system`) at startup.
- `GET /imports`, `GET /imports/{id}`: job with `status` (`processing|completed|partial|failed`), counts,
  `warnings` (code to count), `error_code` and `result` ids.
- Provenance on every item (`source_items`): source (adapter), import timestamp, `external_id`,
  `content_hash`, `processing_status`. **Dedupe** by (source, external id) or (source, content hash);
  duplicates are counted in the job and not re-imported (so rejected proposals do not come back).
- Files become a **Document** (filename label, mime, size, sha256, page count, extracted text) indexed
  in FTS5. `GET /documents?q=` prefix search with `snippet`; `GET /documents/{id}` includes
  `extracted_text` (render as plain text); `DELETE ?confirm=true` also removes its inbox proposals and its provenance record (tasks/events/notes
  already approved are kept; if one of them still points at the provenance record, the record is kept
  with its title, id and file hash wiped so ASTA still treats that item as imported; the file can be
  imported again). When the last document of an import job is deleted the job's file name label and
  file hash are cleared too. Delete-by-source (all documents of one import) is planned, not built.
- **iCalendar** creates events directly (structured data): TZID and floating times, all-day, RRULE
  (validated; DST-correct expansion), dedupe by UID. Reported, not guessed: `recurrence_override_skipped`,
  `cancelled_event_skipped`, `recurrence_unsupported` (event kept once), `exdate_ignored`,
  `timezone_unrecognized`, `end_defaulted` (60 minutes), `invalid_time_range`, `event_without_start`.
  An event that overlaps an existing fixed event or work session is still created (the user chose the
  file) but counted in the job warning `conflicts_with_existing`; nothing existing is moved. This direct
  path exists only for a file the user uploads in the app: events from any other route (feeds,
  future adapters) become `event` proposals in the AI Inbox (`event_proposed_for_review`).
  Re-importing a changed event with the same UID does not update it yet.
- Everything else creates AI Inbox items with `status: pending_review` and no AI: a deterministic rule
  proposes a **task** only for a line that literally contains exactly one date (ISO `2026-06-30`,
  `30.06.2026` day-first, `30 June 2026`, `June 30, 2026`); the title is the line itself. The date becomes
  `deadline_date` **only if a deadline keyword is on the same line** (`due`, `deadline`, `by`, `submit*`,
  `until`; Hebrew `עד`, `הגשה`, `להגשה`, `להגיש`, `מועד אחרון`, `דדליין`; Arabic `حتى`, `قبل`, `التسليم`,
  `تسليم`, `موعد التسليم`, `الموعد النهائي`, `آخر موعد`, `ينتهي`; evidence `literal_date`). Any other
  date gives a task proposal with **no deadline** and evidence `{rule: "date_mentioned", line,
  date_mentioned}`. With no date, one `unclassified` item is created with no invented fields. Imported
  text has invisible characters (Unicode tag characters U+E0000-E007F, zero-width characters, U+2060,
  U+FEFF, U+061C) and bidi overrides removed; LRM/RLM are kept.
- `GET /inbox` (filters `status, classification`), `GET /inbox/{id}` (with `provenance`),
  `PATCH /inbox/{id} {classification?, payload?}` (validated per kind: task, event, note; null removes a
  field; changing the kind starts from that kind's fields, keeping `title`), `POST /inbox/{id}/approve
  {allow_conflict?}` and `POST /inbox/{id}/reject`. Approval is the only way imported text becomes a task,
  event or note (the created task, event or note keeps `source_item_id`; ASTA reads such records as
  untrusted data) and goes through the normal services (so an event that overlaps a fixed event returns
  409 `schedule_conflict` unless confirmed). A `deadline_date` becomes 23:59 that day in the user's time
  zone unless `deadline_at` is set; `unclassified` items must be classified first (409).
  A resolved item cannot be edited, approved or rejected again (409).

## ASTA and voice

Everything here is inside the authenticated API (token and client header as for every route). ASTA
is **off by default** (`TM_AI_PROVIDER=none`): chat answers with an `ai_off` event and the rest of
the app is unchanged. `ollama` is reached on 127.0.0.1 / ::1 only (a host name such as `localhost` is
refused at startup).

Settings: `TM_AI_PROVIDER` (`none|ollama`), `TM_AI_BASE_URL`, `TM_AI_CHAT_MODEL` and
`TM_AI_EXTRACTION_MODEL` (default `qwen3.5:4b-q4_K_M`), `TM_AI_EMBEDDING_MODEL` (`bge-m3`),
`TM_AI_NUM_CTX` (8192), `TM_AI_KEEP_ALIVE`, `TM_AI_TIMEOUT_S`, `TM_AI_USE_EMBEDDINGS` (true),
`TM_AI_AUTO_EXTRACT` (false), `TM_AI_EXTRACT_MAX_CHUNKS` (6), `TM_STT_PROVIDER` (`none|whisper_cpp`),
`TM_STT_MODEL` (`small|large`), `TM_WHISPER_BIN`, `TM_WHISPER_MODEL_PATH`, `TM_STT_TIMEOUT_SECONDS`
(90), `TM_STT_MAX_BYTES` (10 MB), `TM_STT_MAX_SECONDS` (120), `TM_STT_THREADS` (4).

| Method and path | Notes |
|---|---|
| `POST /ai/chat` | Body `{message (<=8000), conversation_id?, history? (<=20), imported? (<=5 {source,title,text})}`. Response is `text/event-stream` with events `delta {text}`, `tool {name,status,error}`, `pending_confirmation {pending}`, `error {code,message,conversation_id}` and a final `done {content,usage,tool_calls,pending[],tainted,truncated,conversation_id}`. Send the returned `conversation_id` with the next message; the server keeps the (sticky) taint state, a client can never clear it |
| `GET /ai/status` | Provider, health, installed and missing models, configured models, metrics summary |
| `GET /ai/metrics?limit=` | Per call: provider, model, operation, tokens, latency, time to first token, error kind (stored in SQLite, no text) |
| `GET /ai/pending` | Actions waiting for confirmation: `{id, tool, tier, arguments, summary, reason, reasons[], from_imported_content, targets[], conversation_id, created_at, expires_at}`; survives restarts, expires after 15 minutes |
| `POST /ai/pending/{id}/confirm` | Query `conversation_id` must equal the pending action's `conversation_id` (else 404, nothing consumed). Executes once through the normal services as actor `asta`; the audit rows carry the pending id (`{status: executed, result}` or `{status: error, error{code,message}}` with a fixed message); 404 if unknown, used or expired. Conflicts are never overridden |
| `POST /ai/pending/{id}/cancel?conversation_id=` | Discards it (audited); same conversation binding as confirm |
| `GET /ai/memories?kind=&limit=&offset=` | `{items,total}` (`total` is the true count); item `{id,kind,text,source,origin: user|asta|imported,metadata,created_at,updated_at,has_embedding}` |
| `GET /ai/memories/export?fmt=json\|markdown` | Every memory (all pages) |
| `PATCH /ai/memories/{id}` `{text?, metadata? (<=4 KB)}` | Edit; audited as `asta.memory.updated` (id and field names only) |
| `DELETE /ai/memories/{id}?confirm=true`, `DELETE /ai/memories?confirm=true[&kind=]` | Delete one or all (`{status, count}`); audited as `asta.memory.deleted` / `deleted_all` (id, kind, count; never text). The WAL is truncated afterwards |
| `POST /inbox/extract/{job_id}?force=false` | Runs ASTA extraction on the text of an import job (untrusted data). The worker itself holds the one-at-a-time lock (409 `extraction_in_progress` if busy); items already `ai_extracted` are skipped unless `force=true`. Creates `pending_review` inbox items with `evidence {rule: "ai_extraction", quote, model_kind, date_text, date_status, needs_review, warnings, model, chunk}`; deduplicated against existing items of the same source (items already `ai_extracted` are skipped; a job is capped at 40 model calls and 15 minutes, then `truncated` is set); never approves. Long text is read in up to `TM_AI_EXTRACT_MAX_CHUNKS` windows (`truncated` if more). Response `{job_id, model, items_processed, chunks, proposals_created, duplicates, irrelevant, dropped, errors, truncated}`. 409 `ai_off`, 404 unknown job, 503 `ai_unavailable` if the model could not be reached for any chunk, 409 `extraction_in_progress` (one at a time) |
| `GET /ai/speech` | Speech status `{stt: {provider, available, ...}, tts: {provider: "client"}}` |
| `POST /ai/transcribe?language=auto\|en\|he\|ar` | Raw WAV body (`Content-Type: audio/wav`; 16 kHz, mono, 16-bit PCM; at most `TM_STT_MAX_BYTES` and `TM_STT_MAX_SECONDS`; this route has its own body limit). Returns `{text, language, audio_seconds, duration_ms, provider, model}`. The audio is written to a random temp file in `<data dir>/stt-tmp` and deleted; neither audio nor text is logged or audited (the audit entry `voice.transcribe` has seconds, language and a character count). Silent clips return `""` without running whisper. 409 `stt_off` when not configured |

Tools, tiers and the confirmation policy: ADR-0007 and ADR-0014. ASTA's own writes appear in
`GET /audit?actor=asta` as `asta.tool.executed|pending|rejected|failed|canceled` (entity `asta_tool`,
ids, enums and field names only) next to the normal entity entries (`task.update`, ...) written by
the services with actor `asta`.

**Relative dates.** `app/ai/dates.py` resolves relative phrases in en/he/ar by fixed rules (`by
Friday` is the next upcoming Friday; `30/6` is day-first with the next year if needed). A date the
model gives for a relative phrase is replaced by the rule's date; if the phrase is ambiguous (`next
week`, `next Friday`, `5/6`) or not understood the proposal has `date_status: "unverified"` and no
date. A time of day is kept only if it is written inside the quoted date phrase.

## Analytics

`GET /analytics/summary?range=day|week&date=YYYY-MM-DD` (both optional: `day`, today). Deterministic
statistics from real data, no AI. The window is the local calendar day, or the week that contains the
date and starts on `preferences.week_start` (monday, sunday or saturday), in `preferences.timezone`; a
day with a DST change is 23 or 25 hours long (`start_at`/`end_at` are the exact UTC bounds). The overdue
sweep runs first so `missed` is current. The date must be within 1970-2199.

**Side effects:** despite being a `GET`, this endpoint runs the overdue sweep first, so it can
write state (overdue tasks, judged by their own deadline, and overdue work sessions, judged by their
own end time, are each marked `missed`, independently) and audit rows (actor `system`).

Response: `range`, `date` (first local day), `days`, `start_at`, `end_at`, `timezone`, `week_start`, and

- `tasks`: `completed` (completed in the window), `canceled`, `missed` (deadline in the window and status
  `missed`), `due` (deadline in the window, not canceled).
- `time`: from work sessions that **start** in the window: `planned_minutes` (not canceled),
  `actual_minutes` (completed), `missed_session_minutes`, and session counts per status. Sessions and
  deadlines are independent: a missed session never counts as a missed deadline.
- `estimate_accuracy`: for tasks completed in the window with `estimated_minutes`, estimate against the
  minutes of the task's completed sessions (all time), per category (`category: null` is
  uncategorized) and `overall`: `ratio` = actual / estimated, `verdict` `under_estimated` (took more
  than 110 %), `over_estimated` (under 90 %), `accurate`, `unknown`. Tasks with an estimate but no
  completed session are counted in `without_sessions`, not as zero minutes.
- `deadlines` (tasks with a deadline in the window, not canceled): `met` (completed on or before),
  `completed_late`, `missed` (status `missed`), `open`, `total`.
- `busiest_hours`: 24 entries `{hour, work_minutes, event_minutes, total_minutes}` by **local** hour
  (non-canceled sessions and timed events including recurrences, clipped to the window; the repeated
  hour of a fall-back day collects both passes, the skipped hour of a spring-forward day stays empty)
  and `top`: up to three busiest hours.
- `streaks`: `current_days` (consecutive local days with a completed task, ending at `as_of` = the last
  day of the window or today if earlier), `longest_days` (within the last 400 days), `as_of`.

The response contains numbers, enums and category names only; it never contains task titles.

## Data management (export, backup, restore, delete)

- `GET /data/export`: `application/zip` with `manifest.json` (format, app and schema version, row counts)
  and `data/<table>.json` for every table, including ASTA's `ai_memory_items` (without embeddings, which are
  derived), `ai_conversations`, `ai_pending_actions` and `ai_metrics`. No session token or credential is included (credentials live
  in the OS keychain; search indexes are rebuilt, not exported). Audited without content.
- `POST /data/backups` makes a consistent copy with SQLite's online backup API into
  `<data dir>/backups/backup-<UTC time>-<schema version>.db` (never overwrites); `GET /data/backups` lists.
  Backups hold all your data; they stay inside the owner-only data directory.
- `POST /data/restore {backup_name, confirm: true}`: the name must be a file this app created in the
  backups folder (no client path is ever used); the backup must pass `integrity_check` and have the same
  schema version as the running app (else 409 `schema_version_mismatch`). A `pre-restore-...` safety
  backup of the current data is taken first, then the data is replaced and the app keeps running. The
  backup's database structure (tables, columns, foreign keys, indexes, triggers, views) must also match
  a freshly migrated database, else 409 `backup_schema_mismatch` (a tampered backup cannot add triggers
  or views); SQLite `trusted_schema` is off while it is read and restored. Names are matched in full
  (no trailing characters).
- `POST /data/delete-all {confirm_phrase: "DELETE ALL MY DATA", delete_backups?: true}` deletes every
  record, rebuilds the search indexes (FTS5 also runs with `secure-delete`, so a deleted note or
  document leaves no token in its index tables), closes the connections, checkpoints and vacuums the
  file (with retries) and starts a fresh workspace with one `workspace.delete_all` audit entry (counts
  only). **Backups are deleted by default** because they hold the data being deleted; send
  `delete_backups: false` to keep them. `pre-restore-*` safety copies are always deleted. The response
  has `backups_deleted`, `backups_kept` and `compaction`: `complete`, or `incomplete` if the checkpoint
  or VACUUM could not finish (traces of deleted data may remain in the file; try again).
- All of these need the normal token and client headers and are audited without free text.

## Audit log and deletion

- Every state change by a user, system (missed derivation) or later ASTA/adapter writes an `audit_logs`
  row (`actor, action, entity, entity_id, before, after`) and a `sync_records` change-log row.
- Snapshots use an **allow-list**: only primary/foreign keys, numbers, booleans, timestamps and a fixed
  set of enum, hash and machine-value columns are stored as-is. Every other text or JSON column
  (title, description, location, display name, note folder, tags, note body, category name and
  `tasks.category`, file name, `external_id`, imported text, inbox proposals, and any column added
  later) appears as `{"chars": n, "sha256": "<12 hex>"}`. A test fails if a text or JSON column is
  ever stored in clear. Rows written for an ASTA tool call carry `tool_call_id` (the pending-action
  id once the executor passes it; see the security review notes). Task history (`/tasks/{id}/history`) keeps field values and
  is deleted with the task.
- Retention: the audit log is append-only for the application, has no automatic expiry, and is removed
  only by `POST /data/delete-all` (one `workspace.delete_all` entry with counts is written afterwards). Deleting an item keeps its audit rows (without text).
- Deleting a task audits each cascaded work session individually. SQLite runs with
  `secure_delete=ON` and a `wal_checkpoint(TRUNCATE)` follows every delete so removed text does not
  linger in the database file or WAL.

## Limits

Datetimes must be within 1970-01-01 and 2200-01-01. Recurrence rules: `UNTIL` is clamped to 2200,
`COUNT` at most 10000, and a rule must produce an occurrence within 10 years of its start. `limit`
at most 500 (200 for notes); `offset` at most 1,000,000.
