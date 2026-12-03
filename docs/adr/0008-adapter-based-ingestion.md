# ADR-0008: Adapter-based ingestion with an approval inbox

- **Status:** Accepted (owner brief)
- **Date:** 2026-12-03
- **Deciders:** Project owner, ASTA Studio

## Context
R-120 to R-125 and R-130 to R-134: many sources, authorized access only, provenance on every item, dedupe, AI Inbox approval, no invented deadlines.

## Decision
All sources implement one adapter contract feeding SourceItem → parser → extractor → InboxItem → user decision. A SQLite-backed job queue runs processing in-process. See INTEGRATIONS.md.

## Consequences
New sources are added without touching the core. Sources without APIs (for example WhatsApp) use export or share import.
