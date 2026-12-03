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
| **15** | Windows desktop | Tauri spike → installer, backend sidecar, signing, auto-update | R-020 (2) |
| **16** | Android | Decide ADR-0011, Capacitor app, share intent, notification listener, LiteRT-LM spike | R-020 (3), R-146 |
| **17** | Sync | E2E-encrypted device sync | R-020 (4), R-211 |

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
