# ADR-0009: Hybrid scheduling: deterministic engine, AI for interpretation

- **Status:** Accepted (owner brief)
- **Date:** 2026-12-03
- **Deciders:** Project owner, ASTA Studio

## Context
R-170 to R-175: deterministic availability and constraint enforcement, AI for understanding and explanation, never overwrite fixed appointments, report impossible schedules.

## Decision
A pure-Python scheduling module computes availability, conflicts and greedy earliest-deadline/priority placement. AI converts requests into constraints and explains results. All plans are proposals. OR-Tools CP-SAT is evaluated in a later spike.

## Consequences
Predictable, testable scheduling (property-based tests). Explanations depend on AI; scheduling does not.
