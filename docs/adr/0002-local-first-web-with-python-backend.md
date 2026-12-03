# ADR-0002: Local-first web app with a local Python backend

- **Status:** Accepted (owner brief)
- **Date:** 2026-12-03
- **Deciders:** Project owner, ASTA Studio

## Context
R-020 requires a responsive website running locally first; R-200 requires local data; the owner proposed React/TS/Vite and Python/FastAPI/SQLite (PRD §14).

## Decision
A React + TypeScript + Vite frontend talks to a FastAPI backend bound to 127.0.0.1. SQLite (WAL) is the single local database. The backend owns persistence, AI orchestration, ingestion and scheduling.

## Consequences
Strong Python ecosystem for AI and document parsing. Desktop packaging later needs the backend bundled as a sidecar. Android cannot easily run the Python backend; see ADR-0011.
