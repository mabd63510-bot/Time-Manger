# Architecture Decision Records

Numbered decisions for Time Manger. Copy `0000-template.md` to add one.

| ADR | Title | Status |
|---|---|---|
| [0001](0001-record-architecture-decisions.md) | Record architecture decisions | Accepted (owner brief) |
| [0002](0002-local-first-web-with-python-backend.md) | Local-first web app with a local Python backend | Accepted (owner brief) |
| [0003](0003-monorepo-layout.md) | Monorepo with shared packages | Proposed |
| [0004](0004-interchangeable-ai-providers.md) | Interchangeable local AI provider layer, Ollama first | Accepted (owner brief) |
| [0005](0005-deadlines-separate-from-work-sessions.md) | Deadlines are separate from work sessions | Accepted (owner brief) |
| [0006](0006-semantic-design-tokens.md) | Semantic design tokens as the single color source | Accepted (owner brief) |
| [0007](0007-asta-tool-only-actions.md) | ASTA acts only through validated tools with confirmation tiers | Accepted (owner brief) |
| [0008](0008-adapter-based-ingestion.md) | Adapter-based ingestion with an approval inbox | Accepted (owner brief) |
| [0009](0009-hybrid-deterministic-scheduling.md) | Hybrid scheduling: deterministic engine, AI for interpretation | Accepted (owner brief) |
| [0010](0010-retrieval-memory-sqlite.md) | Retrieval memory with SQLite FTS5 and sqlite-vec | Proposed |
| [0011](0011-cross-platform-business-logic.md) | Where shared business logic runs on Android | Accepted (option D, decided on the owner's behalf 2026-12-05; blocked per ADR-0016) |
| [0012](0012-fullcalendar-v6-standard.md) | Use FullCalendar v6 Standard packages | Proposed |
| [0013](0013-voice-providers.md) | Voice providers: whisper.cpp input, browser OS voices for output | Accepted (pending owner review) |
| [0014](0014-asta-confirmation-policy.md) | ASTA confirmation policy: tiers, taint rule, persistence | Accepted (pending owner review) |
| [0015](0015-windows-desktop-shell.md) | Windows desktop shell: Tauri 2, PyInstaller sidecar, Rust-side API proxy | Proposed (spike built and measured) |
| [0016](0016-android-app.md) | Android app: Capacitor shell, Chaquopy Python core, Kotlin plugins | Proposed (spike built; option D blocked, owner decision D1 vs B) |
| [0017](0017-device-sync.md) | End-to-end encrypted device sync without a mandatory cloud | Proposed (designed, not implemented) |
| [0018](0018-linked-tasks-on-the-calendar.md) | Tasks linked to an event are done during it and live in the event, not on the calendar grid | Accepted |
