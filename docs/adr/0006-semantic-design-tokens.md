# ADR-0006: Semantic design tokens as the single color source

- **Status:** Accepted (owner brief)
- **Date:** 2026-12-03
- **Deciders:** Project owner, ASTA Studio

## Context
R-061 to R-068: approved palette, semantic status colors independent of theme, no hardcoded colors, labels and icons with colors, WCAG 2.2 AA, RTL.

## Decision
Tokens live in `packages/design-tokens` (primitive, semantic and component layers) and generate CSS variables used by Tailwind and shadcn/ui. Status tokens are a separate group unaffected by theme. A lint rule blocks hex colors in components.

## Consequences
Global look changes happen in one place. Proposed token additions (DESIGN_SYSTEM §3.3) need owner approval.
