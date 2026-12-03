# ADR-0010: Retrieval memory with SQLite FTS5 and sqlite-vec

- **Status:** Proposed
- **Date:** 2026-12-03
- **Deciders:** Project owner, ASTA Studio

## Context
R-160 to R-166: conversation, preference, document, duration and pattern memory; retrieval-based; the user can inspect, edit, export and delete.

## Decision
Store memories and document chunks in SQLite with FTS5 keyword search and sqlite-vec vector search, hybrid ranking and a token budget per prompt. Embeddings come from a local multilingual model.

## Consequences
No extra database server. Must confirm sqlite-vec loads with Python on Windows; fallback options in DEPENDENCIES §3.
