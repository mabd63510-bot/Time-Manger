# ADR-0011: Where shared business logic runs on Android

- **Status:** Proposed — open decision
- **Date:** 2026-12-03
- **Deciders:** Project owner, ASTA Studio

## Context
R-023 asks to reuse business logic across platforms, but the Python backend (ADR-0002) cannot easily run on Android (R-020 step 3).

## Decision
Not decided. Options: (A) move domain rules and scheduling into a TypeScript core shared by all clients, with Python keeping AI and ingestion; (B) Android is a thin client that syncs with the desktop; (C) a Kotlin re-implementation verified by shared contract tests. Must be decided before Phase 4 logic grows large.

## Consequences
The choice affects where Phase 2–5 code lives. Until decided, keep domain logic pure, side-effect-free and covered by language-neutral JSON test cases to ease any later port.
