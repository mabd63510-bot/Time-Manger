# ADR-0011: Where shared business logic runs on Android

- **Status:** Accepted — option D, decided on the owner's behalf on 2026-12-05 (owner instructed
  "don't ask me any questions"; this was the recommendation of the 2026-12-04 traceability audit)
- **Date:** 2026-12-03 (decided 2026-12-05)
- **Deciders:** Project owner, ASTA Studio

## Context
R-023 asks to reuse business logic across platforms, but the Python backend (ADR-0002) cannot easily run on Android (R-020 step 3).

## Decision
Not decided. Options: (A) move domain rules and scheduling into a TypeScript core shared by all clients, with Python keeping AI and ingestion; (B) Android is a thin client that syncs with the desktop; (C) a Kotlin re-implementation verified by shared contract tests. Must be decided before Phase 4 logic grows large.

**Chosen: (D) run the same Python domain, scheduling and storage code on Android** inside the
Capacitor app through Chaquopy (MIT-licensed Python-for-Android Gradle plugin), exposed to the web UI
through a Capacitor plugin instead of HTTP. One implementation of state machines, recurrence and
scheduling; no port to keep in sync. Fallback if the Phase 16 spike fails (APK size, startup time,
native wheels such as lxml/pydantic-core unavailable): option (B), thin client syncing with the desktop.
AI on Android stays separate (LiteRT-LM evaluation, R-146).

## Consequences
The choice affects where Phase 2–5 code lives. Until decided, keep domain logic pure, side-effect-free and covered by language-neutral JSON test cases to ease any later port.
