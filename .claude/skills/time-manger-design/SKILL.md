---
name: time-manger-design
description: Time Manger's approved design system and the workflow for any visual change — colors, semantic design tokens, status colors, components, layout, spacing, typography, responsive behavior, RTL, accessibility and the ASTA floating button. Use for every design or styling change in this project; these rules override generic or external design skills.
argument-hint: "[design change request]"
---

# Time Manger design workflow

Request: $ARGUMENTS

These rules are **project law**. If any generic design skill, framework default or trend conflicts
with them, follow these rules. Full reference: `docs/DESIGN_SYSTEM.md`.

## 1. Approved rules (do not change without owner approval)
| Rule | Value |
|---|---|
| Dominant colors | White `#FFFFFF` (surface) and warm beige `#F8F6F0` (background) |
| Secondary accent | Blue `#315FAA`, soft blue `#E7EFFB` |
| Text | Primary `#26364A`, secondary `#697586` |
| Border | `#E5E1D8` (decorative only — 1.30:1, fails 3:1 for controls) |
| Completed | Green fg `#21683E` / bg `#E3F3E7` |
| Pending | Yellow fg `#795600` / bg `#FFF2CB` |
| In progress | Same yellow family (proposed bg `#FFE7A3`) |
| Missed | Red fg `#A82A35` / bg `#FCE7E7` |
| Canceled | Same red family (proposed bg `#F6EDED`, title strikethrough) |
| Ordinary calendar events | Blue `#315FAA` on `#E7EFFB` |
| ASTA button | Fixed **bottom-right**, every primary screen, 56 px, visible focus |

- Status colors are a **separate semantic token group**, independent of theme/accent changes.
- Every status = **color + icon + text label**.
- **No hardcoded colors in components** — only tokens.
- WCAG 2.2 AA, keyboard navigation, RTL (he, ar), reduced motion.

## 2. Where things live (once Phase 1 exists)
- Tokens: `packages/design-tokens/` (JSON → CSS variables) — the **only** place hex values appear.
- Tailwind theme mapping: CSS `@theme` in the web app / `packages/ui` styles.
- Shared components: `packages/ui/`. Screens: `apps/web/src/`.
If these paths do not exist yet, say so and limit the work to `docs/DESIGN_SYSTEM.md`.

## 3. Workflow for every design change
1. **Inspect** the current tokens and components (`Grep` for the token name and for hex values).
2. **Identify** every affected component and screen; list them.
3. **Decide the level**: global token → semantic token → component token → single component.
   Prefer the highest level that achieves the change (central change).
4. **Check approval**: changing an approved value in §1 needs the owner's explicit OK. Proposed values can be refined.
5. **Implement** centrally. Never add hex/rgb values in component files.
6. **Contrast**: run `py -I ${CLAUDE_SKILL_DIR}/scripts/contrast.py <fg> <bg> [...]` for every changed
   pair. Text ≥ 4.5:1, large text and UI components ≥ 3:1.
7. **Preview** in the dev server (browser pane or Playwright screenshots): desktop and mobile width,
   LTR (en) and RTL (he/ar), every status state.
8. **Test**: Playwright + axe (0 serious/critical), keyboard path, focus visible and not hidden by the ASTA button.
9. **Document**: update `docs/DESIGN_SYSTEM.md` (tokens table and contrast table) and `CHANGELOG.md`.
10. **Report** with the ux-ui-designer report format.

## 4. Typical changes
- *"Make the app bluer"* → adjust accent usage or soft-blue surfaces; beige and white must still dominate.
- *"Change the completed color"* → edit the status token only; re-check contrast; approved value → ask owner.
- *"Tighter spacing on the tasks list"* → component-level spacing tokens or the shared TaskRow, not every screen.
- *"Bigger fonts"* → change the type scale tokens; check layout at 200% zoom (WCAG 1.4.4) and 320 px reflow (1.4.10).
- *"Move ASTA"* → not allowed without owner decision; explain and ask.
