# Time Manger — Requirements Traceability

- **Date:** 2026-12-04
- **Branch audited:** `feature/phase-2-backend` (Phase 1 committed in `ba8eabb`; `backend/` present but
  **not committed** and still being edited)
- **Author:** architect agent (ASTA Studio). Status of this document: *Proposed* until the owner accepts it.
- **Scope:** every requirement in `docs/PRD.md` (R-001 to R-244, N-001 to N-007), checked against the
  Master Project Instructions sections 1–17, the documentation, and the code and configuration.

**Limitation.** The verbatim brief is not stored in the repository. The PRD was checked against the
section-by-section summary of the brief supplied with this audit (sections 1–17). Recommendation F-10
asks the owner to store the original text so future audits can compare word for word.

## Status legend

| Status | Meaning |
|---|---|
| `Done-verified` | Exists in real (non-demo) code, configuration or documentation, with a passing automated test or a direct file check as evidence |
| `Done-demo` | Visible in the Phase 1 web app with synthetic data only; no persistence or real behavior; checks ran against the demo UI |
| `In progress (Phase 2)` | Implemented in the uncommitted `backend/` (with tests listed), not yet wired to the UI or reviewed. Not counted as done |
| `Planned` | Documented with a roadmap phase; no implementation yet |
| `Gap` | Documented, but the current state conflicts with it or a required step was skipped |

Smaller problems inside an otherwise correct row are marked with a gap number (G-xx, see §3).
Backend test results are **not** claimed here: the tests exist, but this audit did not run them
because another engineer is actively editing `backend/`.

## 1. Summary

| Status | Count |
|---|---|
| Done-verified | 29 (of which 15 are the Phase 0 documents R-230–R-244) |
| Done-demo | 24 |
| In progress (Phase 2) | 34 |
| Planned | 76 |
| Gap | 2 (R-021, R-190) |
| **Total** | **165** (158 R-IDs + 7 N-IDs) |

Overall: the documentation preserves every section of the brief. Three weak spots in the PRD were
fixed in this audit (§5). The code does not contradict the non-negotiable rules (no fake AI, ASTA
bottom-right, tokens only, status icon + label, local-only binding), but §3.2 lists 23 open gaps
(numbers G-17 and G-19 are unused), the most important being the undecided Android business-logic location (ADR-0011) while Python
domain code is being written, unrecorded dependency licenses, and stale status text in
`CLAUDE.md`, `README.md` and `docs/PROGRESS.md`.

## 2. Matrix

Columns: **ID** · **Requirement (short)** · **Documented in** · **Phase** · **Status** · **Evidence** · **Notes**.
Paths are relative to the repository root.

### 2.1 Product vision (brief §1)

| ID | Requirement | Documented in | Phase | Status | Evidence | Notes |
|---|---|---|---|---|---|---|
| R-001 | Hourly calendar | PRD §1, ARCH §5–6 | 2, 4 | In progress (Phase 2) | `apps/web/src/pages/CalendarPage.tsx` (demo); `backend/app/api/schedule.py`, `backend/tests/test_schedule_api.py` | UI still on demo data |
| R-002 | To-do / task management | PRD §1, ARCH §5 | 2, 4 | In progress (Phase 2) | `backend/app/services/tasks.py`, `backend/tests/test_tasks.py`; `apps/web/src/pages/TasksPage.tsx` (demo) | |
| R-003 | Personal notes | PRD §1 | 2, 6 | In progress (Phase 2) | `backend/app/services/notes.py`, `backend/tests/test_notes.py` (FTS5 incl. Hebrew) | Roadmap had notes in Phase 6 (note added) |
| R-004 | Document and information management | PRD §1, §7 | 6 | Planned | `apps/web/src/pages/DocumentsPage.tsx` (demo); `GET /documents` returns empty | |
| R-005 | Automatic task extraction | PRD §1, §8, ARCH §8 | 8 | Planned | — | |
| R-006 | Intelligent scheduling | PRD §12, ADR-0009 | 2, 5, 7 | In progress (Phase 2) | `backend/app/scheduling/`, `backend/tests/test_scheduling_properties.py` | Deterministic half only; AI half Phase 7 |
| R-007 | Conversational assistant ASTA | PRD §6, ADR-0007 | 7 | Planned | `apps/web/src/components/asta/Asta.tsx` (UI shell, "Not connected") | No fake answers (test: `Asta.test.tsx`) |
| R-008 | Multiple external sources | PRD §7, INTEGRATIONS | 6, 12 | Planned | — | |
| R-009 | Personal AI memory | PRD §11, ADR-0010 | 9 | Planned | `Memory` table stub in `backend/app/db/models.py` | |
| R-010 | Voice conversations | PRD §10 | 10 | Planned | Mic button disabled in `Asta.tsx` | |
| R-011 | Commercially distributable; usable without programming | PRD §1, §16 | 14–15 | Planned | — | No launcher yet (G-21) |
| R-012 | Incremental development, never all at once | PRD §1, ROADMAP | all | Done-verified | `git log`: 5 phased commits; branches per phase (`docs/HANDOFF.md`) | |

### 2.2 Platforms (brief §2)

| ID | Requirement | Documented in | Phase | Status | Evidence | Notes |
|---|---|---|---|---|---|---|
| R-020 | Order: web → Windows → Android → sync | PRD §2, ROADMAP, rules/architecture.md | 1–17 | Done-verified | Only `apps/web` and `backend/` exist (`git ls-files`) | Order followed so far; re-check every phase |
| R-021 | Architecture ready for all platforms | ARCH §12, ADR-0011 | 2 (decision) | **Gap** | ADR-0011 still "Proposed — open decision" | Python domain logic is being written in Phase 2 before the Android decision (G-01) |
| R-022 | No desktop packaging or Android implementation yet | PRD §2, §18 | 15, 16 | Done-verified | No `apps/desktop`, `apps/android`, `src-tauri` in `git ls-files` | `SyncRecord` table is a schema hook, not sync |
| R-023 | Reuse components, tokens, contracts, logic | ARCH §3, ADR-0003 | 1–2 | In progress (Phase 2) | `packages/design-tokens`, `packages/ui` shared (Done-verified); `packages/contracts` appeared during this audit (uncommitted, in-house generator, no new external dependency); i18n inside `apps/web` | G-01, ARCH §16 #1–2. `backend/app/domain` and `scheduling` import only the standard library and dateutil (portable) |
| R-024 | Works without AI | PRD §2, ARCH §4 | all | In progress (Phase 2) | `backend/tests/test_security.py::test_health_needs_no_token_and_reports_no_ai`; no AI dependency in `backend/pyproject.toml` | Real "provider none" test in Phase 7; T-TR-10 |

### 2.3 Calendar and tasks (brief §3)

| ID | Requirement | Documented in | Phase | Status | Evidence | Notes |
|---|---|---|---|---|---|---|
| R-030 | Hourly, daily, weekly, monthly views | PRD §3.1, ADR-0012 | 1, 4 | In progress (Phase 2) | FullCalendar day/week/month/list in `CalendarPage.tsx`; `GET /calendar` | Hourly = time-grid day view |
| R-031 | 15/30/60-minute blocks | PRD §3.1, ARCH §6 | 1, 2 | In progress (Phase 2) | UI slot switch; `GET /availability?slot_minutes=15\|30\|60` | Default slot should come from preferences (G-07) |
| R-032 | Drag-and-drop scheduling | PRD §3.1 | 2, 4 | In progress (Phase 2) | Demo in-memory DnD + keyboard alternative in `CalendarPage.tsx` | Persistence is HANDOFF step 2 (todo); G-10 |
| R-033 | Recurring tasks and events | PRD §3.1, ARCH §5 | 2 | In progress (Phase 2) | `backend/app/domain/recurrence.py`; `test_domain.py`, `test_tasks.py` (DST cases) | EXDATE / single-instance edits not supported yet |
| R-034 | Priorities and categories | PRD §3.1 | 2, 4 | In progress (Phase 2) | `Priority` enum; `category` free string in `backend/app/db/models.py` | No `Category` entity with token/icon (G-14) |
| R-035 | Assignment deadlines | PRD §3.1, ADR-0005 | 2 | In progress (Phase 2) | `Task.deadline_at`; deadline items in `GET /calendar` | |
| R-036 | Estimated duration | PRD §3.1 | 2 | In progress (Phase 2) | `Task.estimated_minutes` | |
| R-037 | Multiple work sessions per assignment | PRD §3.1, ADR-0005 | 2 | In progress (Phase 2) | `WorkSession` table; `/work-sessions` API | |
| R-038 | Completion tracking | PRD §3.1 | 2 | In progress (Phase 2) | Transitions + `GET /tasks/{id}/history`; `test_tasks.py::test_complete_cancel_reopen_restore` | |
| R-039 | Reminders | PRD §3.1, ARCH §5 | 4 | Planned | No reminder model | ROADMAP listed it in Phase 2; now noted as Phase 4 (G-14) |
| R-040 | Conflict detection | PRD §3.1, ARCH §6 | 2 | In progress (Phase 2) | `backend/app/scheduling/intervals.py`; `test_schedule_api.py::test_session_conflict_409_then_allow_conflict` | Demo keyboard move has no check (G-10) |
| R-041 | Automatic scheduling suggestions | PRD §3.1, ARCH §6 | 5 | Planned | `POST /availability/find` returns candidate slots (precursor) | |
| R-042 | Available-time detection | PRD §3.1, ARCH §6 | 2 | In progress (Phase 2) | `backend/app/scheduling/availability.py`; property tests | |
| R-043 | Daily/weekly productivity statistics | PRD §3.1, §5 | 11 | Done-demo | `AnalyticsPage.tsx`, `DashboardPage.tsx` (computed from synthetic data) | |
| R-050 | Deadlines separate from work sessions | PRD §3.2, ADR-0005 | 2 | In progress (Phase 2) | Separate `tasks` / `work_sessions` tables | |
| R-051 | Missed session ≠ missed deadline | PRD §3.2, ADR-0005 | 2 | In progress (Phase 2) | `test_tasks.py::test_missed_session_does_not_mark_task_missed`; demo + e2e `screens.spec.ts` | |
| R-052 | Five task states | PRD §3.2 | 2 | In progress (Phase 2) | `backend/app/domain/enums.py`; `test_domain.py`; `packages/design-tokens/src/index.ts` | Sessions use `planned` (no token yet, G-20) |

### 2.4 Design system (brief §4)

| ID | Requirement | Documented in | Phase | Status | Evidence | Notes |
|---|---|---|---|---|---|---|
| R-060 | Clean, calm, professional | DESIGN_SYSTEM §1 | 1 | Done-demo | Screenshots from `pnpm test:e2e` (`apps/web/screenshots/`, not committed) | Subjective; owner review |
| R-061 | White + warm beige, blue accents | DESIGN_SYSTEM §3.1 | 1 | Done-demo | `apps/web/src/styles.css` uses `bg-canvas`, `bg-surface`, `accent` | |
| R-062 | Exact initial tokens | DESIGN_SYSTEM §3.1 | 1 | Done-verified | `packages/design-tokens/src/tokens.css`; drift test `tokens.test.ts` | Values match the brief exactly |
| R-063 | Status colors | DESIGN_SYSTEM §3.2 | 1 | Done-verified | `tokens.css` status group; contrast tests in `tokens.test.ts` | In-progress and canceled backgrounds are proposed (D-4) |
| R-064 | Status colors are semantic, theme-independent | DESIGN_SYSTEM §2, ADR-0006 | 1 | Done-verified | Separate `--tm-status-*` group in `tokens.css` / `theme.css` | No second theme exists yet to prove independence |
| R-065 | No hardcoded colors in components | DESIGN_SYSTEM §1, rules/frontend.md | 1 | Done-verified | `eslint.config.js` rule; repo grep of `apps/web/src`, `packages/ui/src`: 0 hex/rgb/hsl | Rule does not cover `.css` files (G-05) |
| R-066 | Labels and icons with every status color | DESIGN_SYSTEM §3.2 | 1 | Done-verified | `packages/ui/src/components/status-badge.test.tsx`; e2e `screens.spec.ts` (5 statuses) | Short calendar events clip the label (G-06) |
| R-067 | Responsive, contrast, keyboard, RTL | DESIGN_SYSTEM §6–9 | 1 | Done-demo | e2e desktop 1440×900 + mobile 390×844; `rtl.spec.ts`; `asta.spec.ts` (keyboard) | he/ar drafts; week start (G-07); D-2 |
| R-068 | WCAG 2.2 AA | DESIGN_SYSTEM §8 | 1+ | Done-demo | `a11y.spec.ts`: axe 0 violations on 10 screens (desktop), 3 (mobile), ASTA open, Hebrew | No manual NVDA pass; mobile axe on 3 screens; G-25 |

### 2.5 Screens (brief §5)

| ID | Screen | Documented in | Phase | Status | Evidence | Notes |
|---|---|---|---|---|---|---|
| R-070 | Dashboard | PRD §5 | 1, 11 | Done-demo | `DashboardPage.tsx` | No "ASTA suggestions" block; quick add disabled (G-08) |
| R-071 | Calendar | PRD §5 | 1, 4 | Done-demo | `CalendarPage.tsx` | Free-time display not shown yet |
| R-072 | Tasks | PRD §5 | 1, 4 | Done-demo | `TasksPage.tsx`; e2e five statuses | |
| R-073 | AI Inbox | PRD §5, §8 | 1, 8 | Done-demo | `InboxPage.tsx` (banner, disabled actions) | |
| R-074 | Notes | PRD §5 | 1, 6 | Done-demo | `NotesPage.tsx` | API exists in Phase 2 |
| R-075 | Documents | PRD §5 | 1, 6 | Done-demo | `DocumentsPage.tsx` | |
| R-076 | Integrations | PRD §5, INTEGRATIONS | 1, 12 | Done-demo | `IntegrationsPage.tsx` (12 sources, "Not connected") | 12 of 32 sources shown (G-08) |
| R-077 | Productivity analytics | PRD §5 | 1, 11 | Done-demo | `AnalyticsPage.tsx` | |
| R-078 | Personal memory | PRD §5, §11 | 1, 9 | Done-demo | `MemoryPage.tsx` (disabled edit/delete/export) | |
| R-079 | Settings | PRD §5 | 1, 14 | Done-demo | `SettingsPage.tsx` (language, theme text, AI status, block size, privacy) | Missing profile, model choice, voice, backups (G-08) |
| R-080 | ASTA on all primary screens | PRD §5 | 1 | Done-demo | `Shell.tsx` renders `<Asta />`; `screens.spec.ts` checks the button on 10 routes | Opening checked on Dashboard only (T-TR-02) |

### 2.6 ASTA (brief §6)

| ID | Requirement | Documented in | Phase | Status | Evidence | Notes |
|---|---|---|---|---|---|---|
| R-090 | Main assistant for every user | PRD §6 | 7 | Done-demo | `Asta.tsx` panel, "Local AI: Not connected" | |
| R-091 | Floating button bottom-right | PRD §6, DESIGN_SYSTEM §7 | 1 | Done-demo | `Asta.tsx` uses physical `right-4 bottom-20` / `md:right-6 md:bottom-6`; `overlap.spec.ts` | No position test (G-04); `CLAUDE.md` wording conflicts (G-03) |
| R-092 | Text conversations | PRD §6 | 7 | Planned | Input UI exists; replies are a labeled system notice (`Asta.test.tsx`) | |
| R-093 | Voice input | PRD §6, §10 | 10 | Planned | Mic button disabled | |
| R-094 | Spoken responses | PRD §6, §10 | 10 | Planned | — | Local-only constraint added to AI_MODELS §3.4 |
| R-095 | Streaming responses | PRD §6, ARCH §7 | 7 | Planned | `role="log" aria-live="polite"` ready | |
| R-096 | File attachments | PRD §6 | 7 | Planned | Attach lists names only, never uploads (`asta.spec.ts`) | |
| R-097 | Document analysis | PRD §6 | 7–8 | Planned | — | |
| R-098 | Task extraction | PRD §6, §8 | 8 | Planned | — | |
| R-099 | Calendar management | PRD §6 | 7 | Planned | — | Via tools over Phase 2 services |
| R-100 | Note management | PRD §6 | 7 | Planned | — | |
| R-101 | Intelligent scheduling | PRD §6, §12 | 7 | Planned | — | |
| R-102 | Personal preferences | PRD §6, §11 | 9 | Planned | `/preferences` API exists (Phase 2) | |
| R-103 | Conversation memory | PRD §6, §11 | 9 | Planned | `Conversation` table stub | |
| R-104 | Proactive recommendations | PRD §6 | 11 | Planned | — | |
| R-105 | English, Hebrew, Arabic | PRD §6, N-003 | 1, 7 | Planned | UI i18n en/he/ar (Done-demo, partial translations) | ASTA language quality must be benchmarked (AI_MODELS §4) |
| R-106 | Understand the 5 example requests | PRD §6, AI_MODELS §4 | 7, 7a | Planned | Listed in the benchmark plan | |
| R-107 | Actions only through validated tools | PRD §6, ADR-0007 | 7 | Planned | — | |
| R-108 | No shell, source code or developer permissions | PRD §6, SECURITY §1, rules/security.md | 7 | Planned | No tools exist today | T-TR-13 |
| R-109 | Confirmation for important changes | PRD §6, ARCH §7 | 7 | Planned | Precursors: `DELETE ?confirm=true`, `allow_conflict` (backend `API.md`) | |

### 2.7 Universal input (brief §7)

| ID | Requirement | Documented in | Phase | Status | Evidence | Notes |
|---|---|---|---|---|---|---|
| R-120 | Extensible adapter-based ingestion | PRD §7, ADR-0008, INTEGRATIONS §1 | 6 | Planned | — | |
| R-121 | 32 listed sources | PRD §7, INTEGRATIONS §2 (#1–32) | 4–16 | Planned | See §2.7a | All 32 preserved in docs |
| R-122 | Supported APIs, explicit permissions | PRD §7, INTEGRATIONS §3 | 6, 12 | Planned | — | |
| R-123 | No unrestricted WhatsApp or file access | PRD §7, INTEGRATIONS #25, SECURITY §6 | 12, 16 | Planned | Integrations card says "Not connected" | |
| R-124 | Manual alternatives where no sync | INTEGRATIONS §2 "Fallback" column | 6, 12 | Planned | — | |
| R-125 | Provenance: source, import time, external id, processing status | PRD §7, ARCH §5, INTEGRATIONS §1 | 2, 6 | In progress (Phase 2) | `SourceItem` in `backend/app/db/models.py` has `adapter`, `source_id`, `external_id`, `content_hash`, `original_created_at`, `imported_at`, `processing_status` | No enum/test for status values yet (T-TR-08) |

#### 2.7a Source-level view of R-121 (not counted separately in §1)

| # (INTEGRATIONS) | Source | Phase | Status |
|---|---|---|---|
| 1 | Manual task creation | 2, 4 | In progress (Phase 2): `POST /tasks`; UI quick add disabled |
| 2 | Direct ASTA conversations | 7 | Planned |
| 3 | Personal notes | 2, 6 | In progress (Phase 2): notes API |
| 4–7 | Pasted text, clipboard (with permission), user-selected files, authorized folders | 6 / 15 | Planned (ASTA attach button only lists file names) |
| 8–12 | PDF, Word, Excel, PowerPoint, text/Markdown | 6 | Planned |
| 13–15 | Screenshots, images, scanned documents | 12 | Planned |
| 16–17 | Audio recordings, voice notes | 10 / 12 | Planned |
| 18 | Websites and URLs | 12 | Planned |
| 19 | iCalendar feeds | 6 | Planned |
| 20–21 | Moodle, university systems | 12 | Planned |
| 22–24 | Google Calendar, Gmail, Outlook | 12 | Planned |
| 25–26 | WhatsApp (export/share only), Telegram | 12 / 16 | Planned |
| 27–29 | Google Drive, OneDrive, Notion | 12 | Planned |
| 30–31 | Android file sharing, authorized Android notifications | 16 | Planned |
| 32 | Future custom integrations | later | Planned |

### 2.8 AI Inbox (brief §8)

| ID | Requirement | Documented in | Phase | Status | Evidence | Notes |
|---|---|---|---|---|---|---|
| R-130 | Approval inbox | PRD §8, ADR-0008 | 8 | Done-demo | `InboxPage.tsx`; `InboxItem` table stub | |
| R-131 | 7 classes | PRD §8 | 8 | Done-demo | `InboxKind` in `apps/web/src/demo/data.ts` has all 7 | Backend `classification` is a free string |
| R-132 | Approve / reject / edit | PRD §8 | 8 | Done-demo | Buttons rendered, disabled | |
| R-133 | Prevent duplicate imports | PRD §8, INTEGRATIONS §1 | 6 | Planned | `content_hash` + `external_id` columns exist | No unique constraint yet |
| R-134 | Never invent deadlines | PRD §8, ARCH §8, SECURITY §5 | 8 | Planned | Demo inbox shows evidence quotes | `evidence_spans` not in schema yet (ARCH §16 #5) |

### 2.9 Local AI (brief §9)

| ID | Requirement | Documented in | Phase | Status | Evidence | Notes |
|---|---|---|---|---|---|---|
| R-140 | Local AI where possible | PRD §9, AI_MODELS §1 | 7 | Planned | — | |
| R-141 | Interchangeable providers | ADR-0004, ARCH §10 | 7 | Planned | — | |
| R-142 | Evaluate Qwen and alternatives | AI_MODELS §3, §7; research §3 | 7a | Planned | Candidate list, unbenchmarked | |
| R-143 | 9 benchmark criteria | AI_MODELS §4 | 7a | Planned | All 9 listed | |
| R-144 | 4B, 8–9B, larger tiers; larger not automatically better | AI_MODELS §2, §7 | 7a | Planned | | |
| R-145 | Ollama first on desktop | ADR-0004, AI_MODELS §6 | 7 | Planned | Ollama 0.40.19 on the dev machine (not integrated) | CVE status unverified (AI_MODELS §7) |
| R-146 | LiteRT-LM for Android | AI_MODELS §3.5 | 16 | Planned | | |
| R-147 | No paid cloud LLM API | PRD §9, §16 | all | Planned | No cloud SDK in any manifest | Holds today |
| R-148 | Track tokens, latency, errors | ARCH §10, AI_MODELS §5 | 7 | Planned | `AIMetric` not in schema yet | |

### 2.10 Voice (brief §10)

| ID | Requirement | Documented in | Phase | Status | Evidence | Notes |
|---|---|---|---|---|---|---|
| R-150 | Evaluate whisper.cpp | AI_MODELS §3.3 | 10 | Planned | | |
| R-151 | Local speech synthesis | AI_MODELS §3.4 | 10 | Planned | | Browser cloud speech excluded (edit in this audit) |
| R-152 | Push-to-talk first | PRD §10, SECURITY §10 | 10 | Planned | | |
| R-153 | Mic permission + visible indicator | DESIGN_SYSTEM §7, SECURITY §10 | 10 | Planned | No mic permission is requested today (`Asta.tsx`) | |
| R-154 | Wake word / continuous listening later | PRD §10, §18 | later | Planned | | |

### 2.11 Memory (brief §11)

| ID | Requirement | Documented in | Phase | Status | Evidence | Notes |
|---|---|---|---|---|---|---|
| R-160 | Conversation memory | PRD §11, ADR-0010 | 9 | Planned | `Conversation`, `ConversationMessage` stubs | |
| R-161 | User preferences | PRD §11 | 9 | Planned | Settings preferences exist in Phase 2; memory of preferences is Phase 9 | |
| R-162 | Document knowledge | PRD §11 | 9 | Planned | | |
| R-163 | Historical task durations | PRD §11 | 9 | Planned | `WorkSession` start/end enables it | Architecture's `actual_minutes` not in schema |
| R-164 | Productivity patterns | PRD §11 | 9, 11 | Planned | | |
| R-165 | Retrieval-based; never send whole history | ARCH §9, ADR-0010 | 9 | Planned | | |
| R-166 | Inspect, edit, export, delete memories | PRD §11, SECURITY §7 | 9 | Done-demo | `MemoryPage.tsx` (actions disabled, labeled) | |

### 2.12 Scheduling (brief §12)

| ID | Requirement | Documented in | Phase | Status | Evidence | Notes |
|---|---|---|---|---|---|---|
| R-170 | Deterministic + AI | ADR-0009, ARCH §6 | 2, 5, 7 | In progress (Phase 2) | Deterministic part in `backend/app/scheduling/` | AI part Phase 7 |
| R-171 | AI understands, estimates, interprets, explains | ARCH §6.5 | 7 | Planned | | |
| R-172 | Deterministic availability, overlaps, constraints | ARCH §6 | 2, 5 | In progress (Phase 2) | `test_scheduling_properties.py` (free slots, buffer) | |
| R-173 | Evaluate OR-Tools | ARCH §6.6 | later | Planned | Version pinned in DEPENDENCIES §4 | |
| R-174 | Never silently overwrite fixed appointments | ARCH §6, rules/backend.md | 2 | In progress (Phase 2) | `intervals.py` docstring; 409 `schedule_conflict`; `test_event_overlap_and_move_conflicts` | Override needs explicit `allow_conflict` |
| R-175 | Report impossible schedules | ARCH §6.4 | 2 | In progress (Phase 2) | `test_schedule_api.py::test_find_reports_impossible_without_inventing_time`; `test_find_slots_never_invents_time` | |

### 2.13 ASTA Studio (brief §13)

| ID | Requirement | Documented in | Phase | Status | Evidence | Notes |
|---|---|---|---|---|---|---|
| R-180 | Separate developer assistant ASTA Studio | DEVELOPMENT_AGENTS | 0 | Done-verified | `.claude/agents/asta-studio.md` | |
| R-181 | Claude Code agents and skills | DEVELOPMENT_AGENTS §3 | 0 | Done-verified | 10 agents, 7 skills, 5 rules; `claude plugin validate` (PROGRESS) | |
| R-182 | 12 capabilities | DEVELOPMENT_AGENTS §2 | 0–1 | Done-verified | Skills `change-feature`, `review-feature`, `time-manger-design`, `project-status`; `.claude/launch.json` (preview); branches (rollback) | Delegation verified in Phase 1 run (PROGRESS); PRD text split into 12 in this audit |
| R-183 | Separate from production ASTA | DEVELOPMENT_AGENTS §1, rules/security.md | 0 | Done-verified | Production ASTA has no code path to `.claude/` | "Never shipped" to be proved by T-TR-15 |
| R-184 | Users never get development permissions | DEVELOPMENT_AGENTS §1 | 14–15 | Planned | No installer yet | T-TR-15 |

### 2.14 Technology stack (brief §14)

| ID | Requirement | Documented in | Phase | Status | Evidence | Notes |
|---|---|---|---|---|---|---|
| R-190 | Confirm compatibility and licensing before installation | DEPENDENCIES | all | **Gap** | DEPENDENCIES §2 "Verified" column is "No" for every installed package; 11 installed packages were not recorded at all | Recorded now in DEPENDENCIES §4a; still to confirm (G-02) |
| R-191 | Frontend: React, TS, Vite, Tailwind, shadcn/ui, FullCalendar Standard, Lucide | PRD §14, ADR-0012 | 1 | Done-verified | `apps/web/package.json`, `packages/ui/package.json` (Radix + cva = shadcn pattern); no premium FullCalendar packages | |
| R-192 | Backend: Python, FastAPI, Pydantic, SQLite, migrations | PRD §14, ADR-0002 | 2 | In progress (Phase 2) | `backend/pyproject.toml`, `backend/app/migrations/`, `test_restart_and_migrations.py` | |
| R-193 | AI: Ollama, providers, whisper.cpp, local TTS, embeddings | AI_MODELS | 7–10 | Planned | | |
| R-194 | Testing: Vitest, Pytest, Playwright, accessibility | TEST_PLAN | 1–2 | In progress (Phase 2) | Vitest, Playwright, axe in Phase 1 (PROGRESS: 42 unit, 67 e2e pass); Pytest + Hypothesis in `backend/tests/` | |
| R-195 | Future: Tauri, Capacitor/Kotlin, LiteRT-LM | ARCH §12 | 15–16 | Planned | | |

### 2.15 Security and privacy (brief §15)

| ID | Requirement | Documented in | Phase | Status | Evidence | Notes |
|---|---|---|---|---|---|---|
| R-200 | Data local by default | SECURITY §1 | 2 | In progress (Phase 2) | `backend/app/config.py` loopback only; SQLite in `.data/` | |
| R-201 | Least privilege | SECURITY §1 | 6–13 | Planned | Dev side: `.claude/settings.json` | Dev permission gaps (G-12) |
| R-202 | Explicit source authorization | SECURITY §1, INTEGRATIONS §3 | 6, 12 | Planned | | |
| R-203 | Secure credential storage | SECURITY §4 | 12 | Planned | Session token only, in `.data/session-token` | |
| R-204 | Workspace isolation | SECURITY §8 | 2 | In progress (Phase 2) | `Scoped.workspace_id` on all user tables | No cross-workspace test yet |
| R-205 | Input validation | SECURITY §3 | 2 | In progress (Phase 2) | Pydantic schemas; `test_security.py` (413, naive datetimes); `test_tasks.py::test_validation_limits` | |
| R-206 | AI tool argument validation | SECURITY §5, ADR-0007 | 7 | Planned | | |
| R-207 | Audit logs | SECURITY §7 | 2 | In progress (Phase 2) | `AuditLog` model; `test_delete_requires_confirm_and_is_audited`, `test_audit_read_and_sync_log` | |
| R-208 | Backup and restore | SECURITY §7, N-006 | 13 | Planned | | |
| R-209 | Data deletion and export | SECURITY §7 | 13 | Planned | Item deletes exist; no export | |
| R-210 | Prompt-injection protection | SECURITY §5, TEST_PLAN §4 | 7–8 | Planned | | |
| R-211 | Secure cross-device communication | SECURITY §11 | 17 | Planned | | |
| R-212 | Imports are untrusted data | SECURITY §5, rules/security.md | 6–8 | Planned | `test_note_body_not_in_audit_or_errors` (precursor) | |
| R-213 | No public AI endpoints | AI_MODELS §6, SECURITY §2 | 2, 7 | In progress (Phase 2) | `test_security.py::test_bind_host_must_be_loopback`, `test_wrong_host_rejected` | Ollama's own bind not checked by the app yet (G-22) |
| R-214 | No credentials, user docs, databases, weights in Git | SECURITY §4, `.gitignore` | 0 | Done-verified | `.gitignore`; `git ls-files` contains none of these | Over-broad patterns (G-11) |
| R-215 | No Claude Code tools for production ASTA | PRD §15, CLAUDE.md rule 1 | 7 | Planned | No production tools exist | T-TR-13 |

### 2.16 Commercial distribution (brief §16)

| ID | Requirement | Documented in | Phase | Status | Evidence | Notes |
|---|---|---|---|---|---|---|
| R-220 | Installable without programming | PRD §16, ARCH §12 | 14–15 | Planned | Today needs Node, pnpm, uv | G-21 |
| R-221 | 7 onboarding steps | PRD §16, AI_MODELS §1, §6 | 14 | Planned | | All 7 listed in the PRD |
| R-222 | Consistent across platforms; explain hardware limits | PRD §16, AI_MODELS §2 | 14–16 | Planned | | |
| R-223 | No mandatory cloud AI cost | PRD §16 | all | Planned | No cloud dependency in any manifest | Holds today |

### 2.17 Non-functional (derived)

| ID | Requirement | Documented in | Phase | Status | Evidence | Notes |
|---|---|---|---|---|---|---|
| N-001 | Offline for non-integration features | PRD §17 | 1–2 | In progress (Phase 2) | Fonts self-hosted via `@fontsource/*`; no CDN in `index.html`; local backend | T-TR-10 |
| N-002 | WCAG 2.2 AA, keyboard, labels, focus | DESIGN_SYSTEM §8 | 1+ | Done-demo | `a11y.spec.ts`, `asta.spec.ts` | Same limits as R-068 |
| N-003 | en/he/ar, RTL, locale dates, week start | DESIGN_SYSTEM §9 | 1–2 | Done-demo | `rtl.spec.ts`, `useFormat.ts` | Partial translations; week start by language (G-07) |
| N-004 | Performance targets | PRD §17 | 4+ | Planned | Not measured; 783 kB JS chunk warning (PROGRESS) | |
| N-005 | Streaming, first token < 2 s | PRD §17 | 7 | Planned | | |
| N-006 | WAL, automatic backups, tested restore | PRD §17 | 2, 13 | In progress (Phase 2) | `test_security.py::test_db_uses_wal_and_foreign_keys`; `test_restart_keeps_data` | Backups not started |
| N-007 | Local-only logs and AI metrics | ARCH §15 | 7, 13 | Planned | Audit log only | |

### 2.18 Phase 0 deliverables (brief §17)

| ID | Deliverable | Status | Evidence | Notes |
|---|---|---|---|---|
| R-230 | `CLAUDE.md` | Done-verified | File exists (commit `9b89daa`) | Status text stale (G-03) |
| R-231 | `README.md` | Done-verified | File exists | Says "Phase 0, no runnable application" (G-03) |
| R-232 | `CHANGELOG.md` | Done-verified | File exists | |
| R-233 | `docs/PRD.md` | Done-verified | File exists | Edited in this audit |
| R-234 | `docs/ARCHITECTURE.md` | Done-verified | File exists | Status updated, §16 added |
| R-235 | `docs/DESIGN_SYSTEM.md` | Done-verified | File exists | |
| R-236 | `docs/ROADMAP.md` | Done-verified | File exists | Delivery notes added |
| R-237 | `docs/AI_MODELS.md` | Done-verified | File exists | |
| R-238 | `docs/SECURITY.md` | Done-verified | File exists | Says "Nothing is implemented yet" (stale after Phase 2) |
| R-239 | `docs/TEST_PLAN.md` | Done-verified | File exists | Status updated, §8 added |
| R-240 | `docs/INTEGRATIONS.md` | Done-verified | File exists | |
| R-241 | `docs/DEVELOPMENT_AGENTS.md` | Done-verified | File exists | |
| R-242 | `docs/DEPENDENCIES.md` | Done-verified | File exists | §4a added |
| R-243 | `docs/PROGRESS.md` | Done-verified | File exists | Header still "Current phase: 0", "Next step: Phase 1" (G-03) |
| R-244 | `docs/adr/` | Done-verified | 12 ADRs + template + index | |

## 3. Gaps

### 3.1 Brief requirements missing or weakened in the documentation (found and fixed in this audit)

| # | Finding | Fix |
|---|---|---|
| G-24a | Brief §17 (Phase 0 deliverables) had no requirement IDs in the PRD | PRD §19 added (R-230–R-244) |
| G-24b | Brief §14 stack rows had no IDs, so they could not be traced | IDs R-191–R-195 added to PRD §14; R-190 clarified to cover every direct dependency |
| G-24c | R-182 merged "implement" and "modify" features, giving 11 of the 12 Studio capabilities | Split in PRD (DEVELOPMENT_AGENTS §2 already had 12) |

All other sections (1–16) were found complete: 10 vision capabilities, platform order, 14 calendar
features, the deadline/session rule and 5 states, exact tokens and status colors, 10 screens,
14 ASTA capabilities and 5 example requests, 32 input sources and provenance fields, 7 inbox
classes, 9 benchmark criteria and 3 model size classes, voice rules, 5 memory kinds, scheduling
rules, ASTA Studio separation, 16 security items and 7 onboarding steps.

### 3.2 Current code or configuration that conflicts with, or does not yet prove, the brief

| # | Requirement | Finding | Where |
|---|---|---|---|
| G-01 | R-021, R-023 | ADR-0011 (where business logic runs on Android) is still open, but Phase 2 writes the domain state machine and scheduler in Python. The ADR said "decide before Phase 4 logic grows large"; that point is now. | `docs/adr/0011-cross-platform-business-logic.md`; `backend/app/domain/transitions.py`, `backend/app/scheduling/` |
| G-02 | R-190 | Installed packages were never marked license-verified, and 11 direct dependencies were not recorded at all (react-router, clsx, class-variance-authority, tailwind-merge, @fontsource/*, jsdom, user-event, jest-dom, pydantic-settings, tzdata, httpx); lucide-react version drift. | `docs/DEPENDENCIES.md` §2, §4; `apps/web/package.json`; `packages/ui/package.json`; `backend/pyproject.toml` |
| G-03 | R-091, R-230/231/243 | `CLAUDE.md` rule 9 says "bottom-*end* in RTL is a decision", which reads as mirroring; `DESIGN_SYSTEM.md` §7, `.claude/rules/frontend.md` and the code use **physical bottom-right** in all languages. `CLAUDE.md` ("Phase 0 … no application code", "Planned stack (not installed yet)"), `README.md` ("no runnable application yet") and `docs/PROGRESS.md` (header "Current phase: 0", "Next step: Phase 1") are stale. | `CLAUDE.md` lines for "Current phase" and rule 9; `README.md` status and "Getting started"; `docs/PROGRESS.md` |
| G-04 | R-091 | No test asserts the bottom-right position (only non-overlap). | `apps/web/e2e/overlap.spec.ts` |
| G-05 | R-065 | The no-hardcoded-colors ESLint rule only checks `.ts/.tsx`; CSS files are unchecked (currently clean). | `eslint.config.js`; `apps/web/src/styles.css` |
| G-06 | R-066 | Short calendar events clip the status text, leaving color and icon without a readable label. | `apps/web/src/pages/CalendarPage.tsx` `renderEvent`; PROGRESS "Known UI issues" |
| G-07 | N-003, R-031 | Week start is derived from the UI language (`firstDay={locale === "en" ? 1 : 0}`) instead of the user preference; default slot is local state. The backend already stores `week_start` and `default_slot_minutes`. Hebrew/Arabic strings are partial drafts with bidi punctuation issues. | `CalendarPage.tsx`; `SettingsPage.tsx`; `backend/app/db/models.py` `UserPreferences`; `apps/web/src/i18n/he.ts`, `ar.ts` |
| G-08 | R-070, R-076, R-079 | Demo screens omit parts of their PRD purpose: Dashboard has no ASTA suggestions; Integrations shows 12 of 32 sources; Settings lacks profile, AI model choice, voice and backups. Acceptable for a demo, but not "done". | `DashboardPage.tsx`, `IntegrationsPage.tsx` (`integrationSources` in `demo/data.ts`), `SettingsPage.tsx` |
| G-09 | rules/frontend.md | Demo UI encodes business rules (only sessions draggable via `eventAllow`; dashboard stats computed client-side). Must come from the API when Phase 2 wiring replaces demo data. | `CalendarPage.tsx`, `DashboardPage.tsx` |
| G-10 | R-040, R-174 | The keyboard "Earlier/Later" alternative moves a session by 30 minutes with no conflict check, so it can be placed on a fixed event silently (demo only). | `CalendarPage.tsx` `moveSession` |
| G-11 | R-214 | `.gitignore` patterns are broader than intended: `token*.json` would hide a `tokens.json` design-token file (and `.claude/settings.json` denies reading it); unanchored `data/`, `models/`, `imports/`, `exports/`, `backups/`, `uploads/` would hide any source folder with those names (for example a future `backend/app/ingestion/imports/`). | `.gitignore`; `.claude/settings.json` deny `Read(**/token*.json)` |
| G-12 | R-201 (dev), CLAUDE.md rule 10 | Permission gaps: the "ask" list does not cover `uv sync`, `uvx`, `pnpm i`, `pnpm dlx`, `npx`, `playwright install` or PowerShell variants of `uv`/`pnpm install`; the deny `PowerShell(Remove-Item -Recurse *)` does not match `Remove-Item -Force -Recurse` or `rm -r`; nothing asks before editing `.claude/settings.json` itself. | `.claude/settings.json` |
| G-13 | R-012 | Roadmap phases no longer match delivery (Phase 1 covered Phase 3 visuals; Phase 2 covers parts of Phases 5–6). | `docs/ROADMAP.md` (note added) |
| G-14 | R-034, R-039 | ROADMAP Phase 2 lists "categories, reminders"; the backend has no `Reminder` model and `category` is a free string without a token/icon. | `backend/app/db/models.py` |
| G-15 | R-125 | Provenance columns exist, but `processing_status` is a free string (no enum, no check) and there is no unique constraint for dedupe. | `backend/app/db/models.py` `SourceItem` |
| G-16 | R-190 | DEPENDENCIES lists TanStack Query as planned; it is not installed (fine) but should be marked "not yet". | `docs/DEPENDENCIES.md` |
| G-18 | R-150, R-151, R-200 | Risk: using the browser Web Speech API would send audio/text to a cloud service. | Documented in `docs/AI_MODELS.md` §3.4 (this audit) |
| G-20 | R-052, R-063, R-066 | Status tokens cover task states + `event` only. The real API returns session status `planned` and event status `scheduled`, which have no token, icon or label; the demo data uses task states for sessions. Phase 2 "colors reflect real states" needs a mapping decision. | `packages/design-tokens/src/index.ts` (`StatusKey`); `backend/API.md` "Status values"; `apps/web/src/demo/data.ts` (`DemoSession.status: TaskStatus`) |
| G-21 | R-011, R-220 | Running the app needs Node, pnpm and uv plus two dev servers; no launcher exists. Expected at this stage; the session-token handoff through the Vite proxy must get a production equivalent. | `backend/API.md` "What the Vite dev proxy must do"; ARCH §16 #8 |
| G-22 | R-213 | The app does not yet check that Ollama itself listens only on 127.0.0.1. | AI_MODELS §6 (planned health check) |
| G-23 | R-183, R-184 | "ASTA Studio never ships" cannot be proved until packaging exists. | T-TR-15 |
| G-25 | R-068 | On mobile the ASTA panel is full-screen (`fixed inset-0`) but `aria-modal="false"` with no focus trap, so keyboard and screen-reader users can move into hidden content behind it (WCAG 2.4.3 / 2.4.11 risk). | `apps/web/src/components/asta/Asta.tsx` |
| G-26 | — | The verbatim brief is not in the repository, so traceability depends on the PRD's transcription. | — |

No conflict was found for: fake AI (ASTA shows "Not connected" and never simulates replies, tested in
`Asta.test.tsx` and `asta.spec.ts`), hardcoded colors in `.ts/.tsx` (0 matches), status icon + label
in the shared badge, ASTA present on all 10 routes, premium FullCalendar packages (none), loopback-only
backend binding, secrets or data in Git (none tracked), and desktop/Android code (none).

## 4. Recommended fixes

### 4.1 Fix now (documentation only, safe)

| # | Fix | Owner |
|---|---|---|
| F-1 | Done in this audit: PRD §14 IDs, PRD §19 Phase 0 deliverables, R-182 split, R-190 clarified, pointer to this file | architect |
| F-2 | Done: DEPENDENCIES §4a lists the unrecorded packages; next, confirm each LICENSE and set "Verified" with the date (G-02) | architect / asta-studio |
| F-3 | Done: TEST_PLAN status and §8 tests T-TR-01…15; ARCHITECTURE status and §16; ROADMAP delivery notes; DESIGN_SYSTEM token-file naming; AI_MODELS local-speech constraint | architect |
| F-4 | Update `CLAUDE.md` rule 9 to "physical bottom-right in all languages (DESIGN_SYSTEM §7, decision D-3)" and its "Current phase" / "Planned stack" sections; update `README.md` status and getting-started (G-03) | asta-studio (outside this agent's edit scope for CLAUDE.md) |
| F-5 | Update `docs/PROGRESS.md` header and "Next step"; record that D-6 is settled in practice (Python 3.13) (G-03) | asta-studio |
| F-6 | Owner decisions still open and blocking: D-2 (secondary text color), D-3 (ASTA in RTL), D-4 (proposed status backgrounds), **ADR-0011** | owner |
| F-10 | Owner: save the original Master Project Instructions as `docs/brief/MASTER_INSTRUCTIONS.md` (no personal data) for word-for-word audits (G-26) | owner |

### 4.2 Phase 2 scope (before Phase 2 is reported done)

| # | Fix | Proves | Agent |
|---|---|---|---|
| F-11 | Decide ADR-0011 (recommendation below) and add shared JSON test vectors for transitions and availability | T-TR-11 | architect → owner; backend-engineer |
| F-12 | Finish `packages/contracts` (started during this audit), use it in the web app instead of `demo/data.ts`, and add the OpenAPI drift test | T-TR-07 | frontend-engineer |
| F-13 | Status mapping for real states: add tokens/labels/icons for session `planned` and event `scheduled` (or map `planned` → pending style with a "Planned" label), approved by ux-ui-designer | e2e status test with backend | ux-ui-designer, frontend-engineer |
| F-14 | Calendar reads `week_start` and `default_slot_minutes` from `/preferences`; Settings writes them | T-TR-05 | frontend-engineer |
| F-15 | Persistent drag-and-drop and keyboard moves go through the API, showing the 409 conflict and asking before `allow_conflict` | T-TR-06 | frontend-engineer |
| F-16 | Fix clipped status labels on short events (put the label in the event's accessible name and a tooltip, or show the icon + abbreviated label) | T-TR-04 | ux-ui-designer, frontend-engineer |
| F-17 | ASTA position test in en/he/ar; open-panel test on all routes; mobile panel as a modal with focus trap (`aria-modal="true"`) | T-TR-01, T-TR-02, axe | frontend-engineer, qa-reviewer |
| F-18 | Extend the no-hardcoded-colors check to CSS files | T-TR-03 | frontend-engineer |
| F-19 | `.gitignore`: anchor `/data/`, `/models/`, `/imports/`, `/exports/`, `/backups/`, `/uploads/`, `/recordings/` to the root (keep `.data/` and `*.db` global) and narrow `token*.json` to `**/oauth-token*.json` / `secrets/`; mirror in `.claude/settings.json` deny rules | T-TR-09 | asta-studio + security-reviewer |
| F-20 | `.claude/settings.json`: add "ask" for `uv sync`, `uvx`, `pnpm i`, `pnpm dlx`, `npx`, `playwright install` and PowerShell equivalents; deny `rm -r *` and `Remove-Item * -Recurse*` variants; "ask" for `Edit/Write(.claude/settings.json)` | manual permission check (as in PROGRESS) | asta-studio + security-reviewer (owner approval) |
| F-21 | `SourceItem.processing_status` as an enum with a check constraint; unique index on `(workspace_id, adapter, external_id)` where `external_id` is not null | T-TR-08 | backend-engineer |
| F-22 | "Backend not running" state on every screen once screens use the API | T-TR-10 | frontend-engineer |
| F-23 | Cross-workspace isolation test (a request can never read another workspace's rows) | Pytest | backend-engineer |

**ADR-0011 recommendation (Proposed, needs owner approval).** Keep Python as the single source of
the domain rules and the deterministic scheduler. On Android, run the same `domain/`, `scheduling/`
and `services/` code in-process through Chaquopy (no HTTP server), with Kotlin only for platform
adapters and LiteRT-LM. Prove it with a spike at the start of Phase 16 (APK size, startup time,
SQLite access, Chaquopy license re-check). Fallback: a Kotlin port (option C) that must pass the same
shared JSON test vectors (T-TR-11). Rejected for now: a TypeScript core (option A) would mean
rewriting Phase 2 code; a thin Android client (option B) breaks local-first use on the phone when
the desktop is off. Constraint from today: `domain/` and `scheduling/` stay free of FastAPI,
SQLAlchemy and AI imports so they can be embedded. ADR-0011 should be updated with this text once
the owner accepts it.

### 4.3 Later phases

| # | Fix | Phase |
|---|---|---|
| F-30 | `Reminder` model and `Category` entity (or an ADR keeping categories as strings with a token map) | 4 |
| F-31 | Dashboard ASTA suggestions, full Settings (profile, model, voice, backups), all 32 sources in Integrations | 7, 11, 12, 14 |
| F-32 | Tool-registry snapshot test; no shell/file/network/code tools | 7 (T-TR-13) |
| F-33 | Ollama bind check in the AI health endpoint; verify the listed Ollama CVEs | 7 |
| F-34 | `InboxItem.evidence_spans`, `AIMetric`, memory embeddings with migrations | 7–9 |
| F-35 | Speech without network (whisper.cpp, local voices only) | 10 (T-TR-14) |
| F-36 | Backups, export, restore tests; manual NVDA pass; performance measurements | 11–13 |
| F-37 | One-click launcher or installer, onboarding, build-content check excluding `.claude/` | 14–15 (T-TR-15) |

## 5. Edits made in this audit

| File | Change |
|---|---|
| `docs/PRD.md` | Traceability pointer in the header; R-182 split into 12 capabilities; IDs R-191–R-195 on the stack table and R-190 clarified; new §19 "Phase 0 deliverables" (R-230–R-244); open questions renumbered to §20 |
| `docs/TEST_PLAN.md` | Status line updated to the real test suites; new §8 with tests T-TR-01 to T-TR-15 |
| `docs/ARCHITECTURE.md` | Status line updated; new §16 "Implementation differences to resolve" |
| `docs/ROADMAP.md` | New "Delivery notes" section (actual slicing of Phases 1–2; reminders and categories stay in Phase 4; ADR-0011 timing) |
| `docs/DEPENDENCIES.md` | New §4a with 11 unrecorded installed packages, version drift and the Python 3.13 note |
| `docs/DESIGN_SYSTEM.md` | §2: current token files and a warning not to name a JSON token file `token*.json` |
| `docs/AI_MODELS.md` | §3.4: local-only constraint for speech (no browser cloud recognition or online voices) |
| `docs/REQUIREMENTS_TRACEABILITY.md` | This file (new) |

Not edited (outside the allowed scope): `CLAUDE.md`, `README.md`, `docs/PROGRESS.md`, `CHANGELOG.md`,
`.gitignore`, `.claude/**`, and anything in `apps/`, `packages/` or `backend/`.
