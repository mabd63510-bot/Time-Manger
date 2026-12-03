# ADR-0005: Deadlines are separate from work sessions

- **Status:** Accepted (owner brief)
- **Date:** 2026-12-03
- **Deciders:** Project owner, ASTA Studio

## Context
R-050, R-051, R-052: assignment deadlines must be separate from scheduled work sessions; a missed session must not mean a missed deadline; five task states.

## Decision
Model `Task` (optional `deadline_at`, `estimated_minutes`, status pending/in_progress/completed/missed/canceled) and `WorkSession` (own start, end and status) as separate entities, one task to many sessions. A task becomes *missed* only when its deadline passes uncompleted. Fixed appointments are a separate `Event` entity.

## Consequences
Clear semantics for statistics and scheduling. The UI shows deadline markers and session blocks differently.
