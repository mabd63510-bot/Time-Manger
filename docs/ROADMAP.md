# Time Manger — Roadmap

Incremental delivery (R-012). Each phase ends with working, tested software and updated docs.
Phases can be split into several Claude Code sessions. Order follows the platform order (R-020).

| Phase | Name | Main outcome | Key requirements |
|---|---|---|---|
| **0** | Documentation and architecture | This documentation set, ADRs, ASTA Studio setup | All (captured) |
| **1** | Foundation | Git repo, Node LTS + pnpm + uv installed (after approval), monorepo scaffold, lint/format, CI, design-tokens package, empty app shell | R-023, R-065, R-190 |
| **2** | Core data and API | SQLite + Alembic, domain model (tasks, sessions, events, categories, reminders), state machines, REST API, OpenAPI → TS client | R-050–R-052, R-125 |
| **3** | App shell and design system | Navigation for the 10 screens, ASTA FAB placeholder, i18n (en/he/ar), RTL, a11y baseline tests | R-060–R-080, R-091 |
| **4** | Calendar and tasks | FullCalendar views (hour/day/week/month), 15/30/60 grid, drag-and-drop + keyboard alternative, recurrence (RRULE), priorities, categories, deadlines, estimates, multiple sessions, completion, reminders, conflict detection | R-030–R-040 |
| **5** | Deterministic scheduling | Available-time detection, suggestion engine, infeasibility reports, no overwrite of fixed events | R-041, R-042, R-170–R-175 |
| **6** | Notes, documents, ingestion framework | Adapter interface, job queue, manual/paste/file import, PDF/DOCX/XLSX/PPTX/TXT/MD parsers, iCalendar import, dedupe, source metadata | R-003, R-004, R-120–R-125 |
| **7a** | Model benchmark spike | Run the `evals/` harness on candidate models on the reference machine; record results | R-142–R-144 |
| **7** | AI provider layer + ASTA chat | Provider interface, Ollama provider, "none" provider, streaming chat, tool registry, confirmations, AI metrics | R-090–R-109, R-141, R-148 |
| **8** | AI Inbox and extraction | Classification, proposals with evidence, approve/edit/reject, no invented deadlines | R-005, R-130–R-134 |
| **9** | Memory | Retrieval memory (FTS5 + vectors), preferences, duration history, memory screen (view/edit/export/delete) | R-160–R-166 |
| **10** | Voice | Push-to-talk, whisper.cpp STT, local/OS TTS, recording indicator | R-150–R-154 |
| **11** | Analytics and dashboard | Daily/weekly stats, estimate accuracy, proactive recommendations | R-043, R-077, R-104 |
| **12** | External integrations | Images/OCR, audio files, URLs, Google Calendar, Gmail, Outlook, OneDrive, Google Drive, Notion, Moodle, Telegram, WhatsApp import | R-121–R-124 |
| **13** | Security hardening | Audit log UI, backup/restore, export, deletion, injection red-team, encryption decision | R-200–R-214 |
| **14** | Onboarding and distribution prep | Profile, hardware detection, model selection and guided download, permissions, sources, theme/language | R-220–R-223 |
| **15** | Windows desktop | Tauri spike → installer, backend sidecar, signing, auto-update. **Status 2026-12-05:** shell, sidecar, Rust token proxy and unsigned NSIS installer built and smoke-tested (`apps/desktop`, ADR-0015); signing, auto-update, streaming chat, graceful shutdown, single-instance and installer install/uninstall test remain | R-020 (2) |
| **16** | Android | Decide ADR-0011, Capacitor app, share intent, notification listener, LiteRT-LM spike. **Status 2026-12-06 (spike, ADR-0016 Proposed):** Capacitor 9 shell with the web dist, Chaquopy 17.2 in-process bridge (no TCP listener), Kotlin share/notification-listener/reminder plugins and a debug APK built and smoke-tested on the x86_64 emulator. **The real backend does not run on Android yet: `pydantic-core` has no Android wheel (ADR-0011 option D blocked), so the app runs on a fallback stub and returns `core_unavailable`.** Owner decision needed: build the wheels or switch to option B. LiteRT-LM spike, signing, Play policy review and real-device tests not started | R-020 (3), R-146 |
| **17** | Sync | E2E-encrypted device sync. **Status 2026-12-06: designed, not implemented** (ADR-0017 Proposed, awaiting owner acceptance and `security-reviewer` review). Sub-phases: S0 sync-ready data model (HLC, change log, tombstones, deterministic ids; can start before the Android decision), S1 encrypted bundle file, S2 LAN live sync with QR pairing + Noise, S3 files and optional data classes, S4 user-owned relay. No code, no dependencies installed | R-020 (4), R-124, R-211 |

## Delivery notes (traceability audit, 2026-12-04)

Actual work has been sliced differently from the table above; the table is kept as the plan of record.
- **Phase 1 as delivered** ("Website and design foundation") covered Phase 1 plus the visual parts of
  Phase 3 (shell, 10 screens, ASTA button placeholder, en/he/ar, RTL, a11y baseline) and a demo of
  Phase 4 calendar views, all with synthetic data.
- **Phase 2 as briefed by the owner** adds, beyond the table: notes CRUD and search, work-session
  conflicts, available-time detection and "impossible" reports (R-040, R-042, R-175), subtasks,
  task history, preferences and profile, and schema stubs for documents, sources, inbox, conversations,
  memories and sync records. **Reminders and a Category entity are not in Phase 2** and stay in Phase 4.
- The ADR-0011 decision (Android business logic) was due "before Phase 4"; domain code now exists in
  Python, so it should be decided during Phase 2.

## Phase 1 entry checklist (next step)

1. Owner approves the documentation and open decisions in `docs/PROGRESS.md`.
2. `git init`, first commit of the docs.
3. Owner approves installing: Node.js LTS, pnpm, uv (Python manager). These are not installed today.
4. Confirm licenses for Phase 1 packages in `docs/DEPENDENCIES.md`.

## Milestones

- **M1 — Usable offline planner (end of Phase 5):** calendar, tasks, scheduling without AI.
- **M2 — ASTA alpha (end of Phase 9):** chat, extraction, inbox, memory locally.
- **M3 — Feature-complete web (end of Phase 14).**
- **M4 — Windows release (Phase 15).**
- **M5 — Android release (Phase 16), M6 — Sync (Phase 17).**
