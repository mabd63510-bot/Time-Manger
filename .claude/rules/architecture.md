# Architecture rules (always loaded)

- Platform order: local web → Windows desktop → Android → sync. Do not implement desktop packaging
  or Android features before their roadmap phase.
- Local-first; the whole app works without AI (AI provider `none`).
- Monorepo layout from `docs/ARCHITECTURE.md` §3: `apps/`, `packages/` (design-tokens, ui,
  contracts, i18n), `backend/`, `evals/`, `docs/`.
- Reuse first: shared tokens, components, contracts and pure domain logic. No copy-pasted logic between apps.
- Deterministic code for availability, conflicts and constraints; AI only interprets, estimates and explains.
- New source = new adapter implementing the adapter contract. New AI ability = new reviewed ASTA tool.
  New model/runtime = provider configuration, not code changes in business logic.
- Significant decisions need an ADR in `docs/adr/`; keep `docs/ARCHITECTURE.md` in sync.
- Workflow: understand → inspect → plan → branch/worktree → implement → test → review → document
  → report actual results → owner approval before merge or release.
