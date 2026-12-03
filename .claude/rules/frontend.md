---
paths:
  - "apps/**/*"
  - "packages/**/*"
---

# Frontend rules (React, TypeScript, Vite, Tailwind, shadcn/ui, FullCalendar)

- TypeScript `strict`; no `any` without a comment explaining why.
- **Colors only through design tokens.** No hex, `rgb()`, `hsl()` or Tailwind arbitrary color values
  (`bg-[#...]`) in components. Hex values live only in `packages/design-tokens`.
- Status UI always shows color + icon (Lucide) + text label. Use the shared status badge component.
- Use CSS logical properties / Tailwind `ms-`, `me-`, `ps-`, `pe-`, `start-`, `end-` for RTL.
  The ASTA button's physical bottom-right position is the documented exception.
- All user-visible strings go through i18n (en, he, ar). No hardcoded UI text.
- Every interactive element is keyboard reachable with a visible focus ring; drag-and-drop has a
  keyboard/button alternative.
- FullCalendar: Standard (MIT) plugins only. Never import premium plugins.
- API types and client come from `packages/contracts` (generated). Do not hand-write duplicates.
- No business rules (status transitions, scheduling) in the UI; call the API.
- Render model output as text or sanitized Markdown; never `dangerouslySetInnerHTML` with model or imported content.
- Fonts and assets are self-hosted; no runtime CDN calls.
- Tests: Vitest for components/hooks, Playwright + axe for flows. See `testing.md`.
