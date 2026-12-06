# Time Manger — Architecture

Status: Draft v0.1. Proposed architecture. Implemented so far (2026-12-04): the web shell,
design tokens and UI kit (Phase 1, committed, synthetic data) and a local FastAPI backend
(Phase 2, in progress on `feature/phase-2-backend`, not yet committed). Differences between this
document and the code are listed in §16. Decisions are tracked in `docs/adr/`.

## 1. Goals and constraints

- Local-first: data and AI on the user's device by default (R-200, R-140).
- Works without AI (R-024): AI is an optional layer on top of a complete deterministic core.
- Four platforms in order: local web, Windows desktop, Android, sync (R-020); architecture ready
  for all, implementation of desktop and Android deferred (R-021, R-022).
- Reuse components, tokens, contracts and logic (R-023).
- Interchangeable AI providers (R-141); production ASTA isolated from developer tooling (R-108, R-215).

## 2. System overview

```
┌──────────────────────────── User device ────────────────────────────┐
│                                                                     │
│  Web UI (React + TS + Vite)      ── later wrapped by ──  Tauri (Win)│
│  apps/web                                                Capacitor  │
│    │  typed API client (generated from OpenAPI)          (Android)  │
│    ▼  HTTP + SSE/WebSocket on 127.0.0.1 only                         │
│  Local API (FastAPI + Pydantic)  backend/                            │
│    ├─ Domain core: tasks, sessions, events, notes, documents         │
│    ├─ Scheduling engine (deterministic; OR-Tools later)              │
│    ├─ Ingestion: adapter registry + job queue + AI Inbox            │
│    ├─ ASTA orchestrator: tool registry, validation, confirmations   │
│    ├─ Memory: retrieval (FTS5 + vector), memory store               │
│    ├─ AI provider layer: Ollama | other local | (future others)     │
│    ├─ Voice: whisper.cpp STT, local TTS                              │
│    └─ Security: auth token, audit log, keyring, backup/export        │
│    │                                                                 │
│    ▼                                                                 │
│  SQLite (WAL) + FTS5 + sqlite-vec   │  File store (documents, audio) │
│                                     │  OS keychain (credentials)     │
│  Ollama on 127.0.0.1:11434 (separate process, never public)          │
└─────────────────────────────────────────────────────────────────────┘
        ▲ OAuth / APIs (only for sources the user connects)
        │ Google, Microsoft Graph, Moodle, Notion, Telegram, iCal URLs …
```

## 3. Repository layout (proposed monorepo, ADR-0003)

```
/
├─ apps/
│  ├─ web/                 React + Vite app (Phase 1+)
│  ├─ desktop/             Tauri shell (future; placeholder only when started)
│  └─ android/             Capacitor + Kotlin native plugins (future)
├─ packages/
│  ├─ design-tokens/       Token JSON → CSS variables, Tailwind theme, Android resources
│  ├─ ui/                  Shared React components (shadcn/ui based)
│  ├─ contracts/           OpenAPI schema + generated TS types and client
│  └─ i18n/                Translation catalogs (en, he, ar)
├─ backend/
│  ├─ app/
│  │  ├─ api/              FastAPI routers (thin)
│  │  ├─ domain/           Entities, rules, state machines (no I/O)
│  │  ├─ services/         Use cases (tasks, calendar, notes, documents)
│  │  ├─ scheduling/       Availability, conflicts, suggestion engine
│  │  ├─ ingestion/        Adapter interface, registry, parsers, jobs
│  │  ├─ assistant/        ASTA orchestrator, tools, confirmations, prompts
│  │  ├─ ai/               Provider interface + providers (ollama, …), metrics
│  │  ├─ memory/           Memory store, embeddings, retrieval
│  │  ├─ voice/            STT/TTS adapters
│  │  ├─ security/         Auth, audit, secrets (keyring), validation helpers
│  │  ├─ sync/             Device sync (ADR-0017, designed only): HLC, change log, merge rules, transports
│  │  └─ db/               SQLAlchemy models, Alembic migrations
│  └─ tests/
├─ docs/                   This documentation and ADRs
├─ evals/                  AI evaluation datasets and benchmark harness (synthetic data only)
└─ .claude/                ASTA Studio agents, skills, rules (development only)
```

## 4. Layers and responsibilities

| Layer | Responsibility | Rules |
|---|---|---|
| UI | Presentation, interaction, a11y, i18n | Only design tokens; no business rules beyond input hints |
| Contracts | API types shared by all clients | Generated from backend Pydantic models (single source) |
| API | HTTP routing, auth, request validation | Thin; delegates to services |
| Services | Use cases and transactions | Write the audit log for state changes |
| Domain | Entities, invariants, state machines | Pure Python, fully unit-testable, no AI calls |
| Scheduling | Deterministic availability and planning | Never moves fixed events; reports infeasibility |
| Assistant | Turns language into tool calls | Only registered tools; validated args; confirmation tiers |
| AI providers | Model I/O behind an interface | Swappable; metrics recorded for every call |
| Ingestion | Bring data in; extract candidates | All output lands in AI Inbox or as raw items, never auto-applied silently |
| Sync (planned, ADR-0017) | Replicate user data between paired devices | Applies remote changes only through services (validation, invariants, audit); never calls AI, never creates ASTA tool calls, never runs the scheduler |
| Persistence | SQLite, files, keychain | Migrations for every schema change |

**Works without AI:** the domain, scheduling (rules-based suggestions), ingestion parsers (iCal,
manual, file storage) and all screens work with the AI provider set to "none". AI-only features
(ASTA chat, extraction, voice) show a clear "AI is off" state.

## 5. Core domain model (proposed, ADR-0005)

```
Category(id, name, color_token, icon)
Task(id, kind: task|assignment, title, description, priority, category_id,
     status: pending|in_progress|completed|missed|canceled,
     deadline_at?, estimated_minutes?, recurrence_rule?, source_item_id?,
     created_at, updated_at, completed_at?)
WorkSession(id, task_id, start_at, end_at,
     status: planned|in_progress|completed|missed|canceled, actual_minutes?)
Event(id, title, start_at, end_at, all_day, location?, recurrence_rule?,
     is_fixed: true, source_item_id?, external_id?)
Reminder(id, target_type, target_id, remind_at, channel, status)
Note(id, title, body_md, links[], source_item_id?)
Document(id, filename, mime, sha256, storage_path, source_item_id, extracted_text_ref)
SourceAccount(id, adapter, display_name, scopes, credential_ref (keychain), status)
SourceItem(id, source_account_id?, adapter, external_id?, content_hash,
     original_created_at?, imported_at, processing_status, raw_ref)
InboxItem(id, source_item_id, classification, proposed_payload(JSON), confidence,
     evidence_spans, status: proposed|approved|edited|rejected|duplicate)
Memory(id, kind: preference|fact|conversation|document|duration|pattern,
     content, embedding_ref, source, created_at, last_used_at, user_editable)
AuditLog(id, at, actor: user|asta|system|adapter, action, target, before, after, tool_call_id?)
AIMetric(id, at, provider, model, operation, input_tokens, output_tokens,
     ttft_ms, total_ms, success, error_code)
```

**State rules**
- `WorkSession.missed` happens when its end passes without completion. It never changes `Task.status`
  by itself (R-051). The scheduler may propose rescheduling.
- `Task.missed` happens only when `deadline_at` passes and the status is not completed or canceled.
- `Task.in_progress` happens when a session starts or the user sets it.
- Recurrence uses iCalendar RRULE (RFC 5545) for both tasks and events, expanded on read.

## 6. Scheduling engine (ADR-0009)

1. **Availability:** working hours and preferences, minus fixed events, existing sessions, buffers
   and blocked time, on a 15/30/60-minute grid.
2. **Conflict detection:** interval overlap checks on create, move and import; conflicts are shown,
   never auto-resolved over fixed events.
3. **Suggestions (v1 heuristic):** earliest-deadline-first and priority-weighted greedy placement
   of remaining estimated work into free slots before deadlines, respecting max session length and
   preferred times.
4. **Infeasibility:** if remaining work does not fit before a deadline, return a structured
   "impossible" report (shortfall minutes, conflicting constraints) instead of inventing time.
5. **AI role:** turn requests into constraints ("two hours for studying", "prefer evenings"),
   estimate durations using historical data, and explain the proposed plan. Every plan is a
   **proposal** that the user confirms.
6. **Advanced (later):** Google OR-Tools CP-SAT when greedy quality is insufficient (evaluate in a spike).

## 7. ASTA orchestration (ADR-0007)

- **Tool registry:** each tool has a name, a JSON-Schema of arguments (Pydantic), a risk tier and a handler
  that calls the services layer. There is no generic "execute" tool. There is no shell, file-system or
  source-code access.
- **Risk tiers:**
  - *Read* (list events, find free time, search notes): runs automatically.
  - *Propose* (extract tasks, draft schedule): writes only to AI Inbox or returns a preview.
  - *Change* (create, move, update, complete): the user confirms in the UI; batch actions show a diff.
  - *Destructive or external* (delete, bulk move, send anything outside, disconnect a source): explicit
    confirmation every time.
- **Flow:** user message → retrieve context (memory, relevant items) → model with tool schemas →
  validate tool call → policy check (tier, scope, rate) → execute or ask to confirm → audit log →
  stream answer.
- **Untrusted content:** documents and messages are put inside clearly delimited data blocks.
  Tool calls whose arguments come from imported content need confirmation; content can never raise
  privileges (SECURITY §5).
- **Streaming:** Server-Sent Events from API to UI.

## 8. Ingestion pipeline (ADR-0008)

```
Adapter.fetch()/import() → SourceItem (dedupe by external_id + content_hash)
   → Parser (pdf/docx/xlsx/pptx/md/ics/image-OCR/audio-STT) → normalized text + metadata
   → Extractor (AI optional; rules for iCal) → InboxItem proposals with evidence spans
   → User approve/edit/reject → domain objects (Task/Event/Note/Memory)
```
- Adapter interface: `id, capabilities, auth_type, required_permissions, connect(), sync(cursor),
  import_file(), disconnect()`.
- Processing status: `received → queued → processing → needs_review | processed | ignored | failed`.
- Background jobs: SQLite-backed job table with a single in-process worker (no external broker).
- Extraction must cite evidence; if no date is present, `deadline_at` stays empty with reason
  "not stated" (R-134).

## 9. Memory and retrieval (ADR-0010)

- SQLite **FTS5** for keyword search plus **sqlite-vec** for vector search (proposed), hybrid ranking.
- Multilingual embedding model served locally (see `docs/AI_MODELS.md`).
- Only the top-k relevant memories and items enter a prompt (R-165), with a token budget.
- Memory screen shows the source and allows edit, delete and export (JSON/Markdown) (R-166).

## 10. AI provider layer (ADR-0004)

```python
class AIProvider(Protocol):
    capabilities: set[Capability]  # chat, stream, tools, json_schema, vision, embeddings
    async def chat(messages, tools=None, response_schema=None, stream=False) -> ...
    async def embed(texts) -> list[list[float]]
    async def health() -> ProviderHealth
```
- First implementation: **Ollama** (HTTP on `127.0.0.1:11434`).
- A "none" provider makes the app fully functional without AI.
- Every call records an `AIMetric` row (tokens, time to first token, total latency, errors) (R-148).
- Model choice per task (chat, extraction, vision, embeddings) is configurable.
- Voice uses separate `STTProvider` and `TTSProvider` interfaces.

## 11. API and contracts

- REST + JSON for CRUD; SSE for ASTA streaming and job progress.
- OpenAPI generated by FastAPI → TypeScript types and client in `packages/contracts`.
- Versioned under `/api/v1`. Timestamps are ISO 8601 UTC plus an IANA time zone per user.

## 12. Cross-platform plan

| Platform | Plan | Open question |
|---|---|---|
| Local web (Phase 1) | Python backend + Vite dev server; later the backend serves the built UI | Launcher for non-technical users |
| Windows (Phase 15 spike built, ADR-0015) | `apps/desktop`: Tauri 2.13.0 shell serving the built web app over the custom scheme `tm` (`http://tm.localhost/`), backend as a PyInstaller one-dir sidecar on a random 127.0.0.1 port, Rust-side `/api/v1` proxy that injects the session token (the page never sees it), empty Tauri capabilities, strict CSP, unsigned NSIS per-user installer | Signing certificate and auto-update key (owner); backend token via env/stdin; streaming chat through the custom scheme; graceful shutdown; single-instance guard; Ollama/whisper detection. **Measured 2026-12-05:** installer 31.3 MiB (32,816,009 bytes); sidecar one-dir 64.1 MB in 734 files; shell exe 4.8 MB; PyInstaller build about 80 s; sidecar to healthy 3.6 s (first run), shell launch to healthy 2.3 s (warm); working set about 120 MB backend + 28 MB shell (WebView2 processes about 1 GB across 25 helper processes with the CDP smoke attached) |
| Android (later) | Capacitor shell reusing the web UI; Kotlin plugins (share intent, notifications listener, LiteRT-LM) | **Where business logic runs on Android** (ADR-0011, open) |
| Sync (Phase 17, designed, not implemented; ADR-0017 Proposed) | End-to-end encrypted operation log with hybrid logical clocks and domain merge rules; LAN pairing by QR + Noise and an encrypted bundle file first, user-owned relay later; no mandatory cloud. See §17 | Owner acceptance of ADR-0017; Noise library review; vendor relay only if monetization is decided (PRD open question 3) |

**ADR-0011 (Accepted, option D):** run the same Python core on Android through Chaquopy, with (B) a
thin client syncing with the desktop as the fallback. ADR-0016 found D blocked by missing Android
wheels (`pydantic-core`, patched `lxml`); the owner must choose D1 (build the wheels) or B. The sync
design (§17) works for both.

## 13. Data storage locations

- Development: `./.data/` in the repo (git-ignored).
- Production (proposed): `%LOCALAPPDATA%\TimeManger\` on Windows (resolved with `platformdirs`),
  app-private storage on Android.
- Credentials: OS keychain (Windows Credential Manager through `keyring`), never in SQLite or files.
- Encryption at rest (open): SQLCipher or OS-level (BitLocker) guidance; see SECURITY.

## 14. Toolchain decisions from the 2026-12 review

See `docs/research/2026-12-tooling-review.md` and `docs/DEPENDENCIES.md` §4.
- Node.js 26 LTS + pnpm 12 workspaces; TypeScript pinned to 6.0.x for typescript-eslint compatibility.
- Calendar: FullCalendar v6 Standard packages (ADR-0012, Proposed); revisit v7 when its RTL support is verified.
- Backend (Phase 2+): uv-managed Python 3.12/3.13 so SQLite is ≥3.41; plain `fastapi`; `lxml>=6.1`.
- Ollama is reached **only** by the backend through an endpoint allow-list; the browser never calls Ollama directly.
- Vector search via sqlite-vec behind a `VectorIndex` interface (pre-1.0 library; fallback possible).
- Android (ADR-0011) gains a further option: run Python on Android with **Chaquopy** (MIT), alongside
  a TypeScript core or a Kotlin port.
- Windows (Phase 15): Tauri 2.13 with the backend as a sidecar; built as a spike in `apps/desktop`
  (ADR-0015, section 12); code signing cost and certificate still to be decided by the owner.

## 15. Observability

Local structured logs (JSON lines, rotated, PII-redacted), audit log table, AI metrics table,
and a diagnostics screen. No telemetry leaves the device without explicit opt-in.

## 16. Implementation differences to resolve (traceability audit, 2026-12-04)

Observed in the code; each needs either a code change or an update of this document.

| # | This document | Code today | Proposed resolution |
|---|---|---|---|
| 1 | `packages/i18n` holds translation catalogs | Catalogs live in `apps/web/src/i18n/` | Acceptable while only the web app exists (Tauri and Capacitor reuse the web UI); move to `packages/i18n` before a second client needs them |
| 2 | `packages/contracts` with a generated TS client (§11) | Being created in the Phase 2 frontend step (uncommitted on 2026-12-04); committed screens still use `apps/web/src/demo/data.ts` | Finish generation from the backend OpenAPI and add the drift test T-TR-07 |
| 3 | `Category` entity with `color_token` and `icon` (§5) | `category` is a free string on tasks and events | Phase 4: add the entity, or record a decision that categories stay strings with a fixed token map |
| 4 | `Reminder` entity (§5); ROADMAP Phase 2 lists reminders | No reminder model in `backend/app/db/models.py` | Phase 4 (R-039); ROADMAP note added |
| 5 | `InboxItem.evidence_spans`, `Memory.embedding_ref/last_used_at`, `AIMetric` (§5) | Not in the Phase 2 schema | Add with migrations in Phases 7–9 |
| 6 | Domain rules are pure and portable (ADR-0011) | Domain rules are being written in Python in Phase 2 while ADR-0011 is undecided | Decide ADR-0011 now; until then keep `domain/` and `scheduling/` pure and add shared JSON test vectors (T-TR-11) |
| 7 | UI holds no business rules (rules/frontend.md) | Demo UI encodes "only sessions are draggable" and week start by language | Replace with API data and `/preferences` in the Phase 2 frontend step |
| 8 | Session token required on every request (SECURITY §3) | Implemented in the backend; the browser gets it through the Vite dev proxy only | Production launcher (Phase 14) must provide an equivalent that never exposes the token to page scripts |
| 9 | Sync change log with HLC, field clocks and tombstones (§17, ADR-0017) | Unused `sync_records` stub (integer version, no field clocks); rows are hard-deleted; all-day events stored as UTC instants | Sync phase S0 replaces the stub with `sync_changes` + `sync_row_meta`, adds Recently deleted and local-date all-day events, with migration tests (T-SY-06) |

## 17. Device sync (ADR-0017, Proposed; designed, not implemented)

Summary of `docs/adr/0017-device-sync.md`; the ADR is authoritative.

- **Model:** operation log (`sync_changes`, keyed by origin device and sequence) with hybrid logical clocks; per-field
  last-writer-wins registers kept in a side table (`sync_row_meta`) so domain tables and API contracts do not change;
  tombstones with a 30-day Recently deleted payload and id-only tombstones kept indefinitely; deterministic UUIDv5 ids for
  singletons, imported items, inbox-approved objects and recurrence overrides. Instants in UTC plus IANA zone; all-day events as
  local dates.
- **Merge rules (pure `sync/merge.py`):** fixed-event time changes made concurrently converge but always raise a visible conflict
  record with restore; sessions and deadlines are separate rows and a session never writes its task; task status uses
  causal order, then `completed > canceled > in_progress > pending` for concurrent edits, and `missed` is always re-derived;
  delete wins with restore; note bodies keep a conflict copy; taint flags merge by OR; a mass-change guard pauses large deletes.
- **Never synced:** keychain secrets, tokens, feed URLs, device keys, model weights, embeddings, AI metrics, pending ASTA actions,
  import jobs, OS permission state, logs, backups.
- **Transport:** v1 is LAN direct (desktop-only listener, default off, Noise XXpsk3 pairing from a QR, Noise KK sessions) and an
  HPKE-sealed bundle file (R-124); a user-owned relay comes later; a vendor relay only if the owner decides monetization.
  Under ADR-0011 fallback B the phone keeps a read-only snapshot and an intent queue replayed through the desktop API.
- **Keys:** X25519 device keys; Windows Credential Manager through `keyring`; Android Keystore-wrapped key through the
  SecretStore plugin ADR-0016 already needs. Pairwise encryption, no group key; revocation is final; "delete all" offers
  this device only or everywhere.
- **Phases:** S0 data model (can start now), S1 bundle file, S2 LAN live sync, S3 files and optional data classes, S4 user-owned
  relay. Tests T-SY-01 to T-SY-17 in `docs/TEST_PLAN.md` §9, centred on Hypothesis convergence properties.
