# ADR-0001: Record architecture decisions

- **Status:** Accepted (owner brief)
- **Date:** 2026-12-03
- **Deciders:** Project owner, ASTA Studio

## Context
The project will be built incrementally across many Claude Code sessions. Decisions must survive between sessions and be visible to ASTA Studio agents.

## Decision
Record significant decisions as numbered Markdown ADRs in `docs/adr/` using `0000-template.md`. Status is *Accepted (owner brief)* when the decision comes directly from the owner's master instructions, and *Proposed* when it is an ASTA Studio recommendation awaiting approval.

## Consequences
Every architectural change needs an ADR or an update to one. Superseded ADRs stay in place with a pointer to the new one.
