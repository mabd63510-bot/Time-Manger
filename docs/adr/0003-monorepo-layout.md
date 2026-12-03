# ADR-0003: Monorepo with shared packages

- **Status:** Proposed
- **Date:** 2026-12-03
- **Deciders:** Project owner, ASTA Studio

## Context
R-023 requires reuse of UI components, design tokens, data contracts and business logic across web, desktop and Android.

## Decision
One repository with `apps/` (web, desktop, android), `packages/` (design-tokens, ui, contracts, i18n), `backend/`, `evals/` and `docs/`. pnpm workspaces for JavaScript; uv for Python. Layout in ARCHITECTURE §3.

## Consequences
One place for agents to understand the whole project. Requires workspace tooling in Phase 1.
