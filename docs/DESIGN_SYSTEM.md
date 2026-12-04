# Time Manger — Design System

Status: Draft v0.1. Tokens below are the approved initial values from the brief plus clearly
marked **proposed** additions. Proposed values need owner approval before they become final.

## 1. Principles

- **Calm and professional.** White and warm beige dominate; blue is the secondary accent.
- **Meaning never relies on color alone.** Every status shows a color, an icon and a text label.
- **Tokens, not hex codes.** Components use semantic tokens only. Hardcoded colors in components
  are not allowed (lint-enforced in Phase 1).
- **Accessible by default.** WCAG 2.2 AA, keyboard-first, visible focus, reduced motion, RTL.
- **One source, many platforms.** Tokens live in one package and generate CSS variables, Tailwind
  theme values and (later) Android resources.

## 2. Token architecture

Three layers:

1. **Primitive tokens**: raw palette (`beige-50`, `blue-600`, `green-700` …). Never used directly by components.
2. **Semantic tokens**: purpose (`color.bg.canvas`, `color.text.primary`, `color.status.completed.fg`).
3. **Component tokens** (only when needed): `calendar.event.appointment.bg`, `asta.fab.bg`.

Status tokens are a **separate semantic group** that does not change when the primary theme or
accent changes (R-064). Theme changes swap the base and accent tokens only.

Delivery format (proposed): tokens in JSON (W3C Design Tokens format) inside
`packages/design-tokens`, built into CSS custom properties consumed by Tailwind v4 `@theme`
and shadcn/ui variables. See ADR-0006.

Current implementation (Phase 1): the runtime source is `packages/design-tokens/src/tokens.css`
(raw values) and `theme.css` (Tailwind mapping), mirrored in `src/index.ts` for tests. If a JSON
token file is added later, **do not name it `tokens.json` or `token*.json`**: the root `.gitignore`
and the Claude Code deny rules treat `token*.json` as a credential file, so it would be silently
left out of Git and unreadable to agents. Use a name such as `design-tokens.json`.

## 3. Color tokens

### 3.1 Base (approved)

| Semantic token | Value | Use |
|---|---|---|
| `color.bg.canvas` | `#F8F6F0` | App background (warm beige) |
| `color.bg.surface` | `#FFFFFF` | Cards, panels, dialogs |
| `color.border.subtle` | `#E5E1D8` | Decorative dividers, card outlines |
| `color.accent.primary` | `#315FAA` | Primary buttons, links, selection, focus ring |
| `color.accent.soft` | `#E7EFFB` | Selected rows, hover, info backgrounds |
| `color.text.primary` | `#26364A` | Body and headings |
| `color.text.secondary` | `#697586` | Supporting text, metadata |

### 3.2 Status (approved, semantic, theme-independent)

| Status | Foreground | Background | Icon (Lucide, proposed) | Label (EN) |
|---|---|---|---|---|
| Completed | `#21683E` | `#E3F3E7` | `circle-check` | Completed |
| Pending | `#795600` | `#FFF2CB` | `circle-dashed` / `clock` | Pending |
| In progress | `#795600` (approved family) | **proposed `#FFE7A3`** | `circle-dot` / `loader` | In progress |
| Missed | `#A82A35` | `#FCE7E7` | `circle-alert` | Missed |
| Canceled | `#A82A35` (approved family) | **proposed `#F6EDED`** + strikethrough title | `circle-x` / `ban` | Canceled |
| Appointment (event) | `#315FAA` | `#E7EFFB` | `calendar` | Event |

In progress and Pending share the yellow family, and Missed and Canceled share the red family,
as the brief requires. Each pair is told apart by its **icon, label and a slight background shift**,
never by color alone.

### 3.3 Proposed additions (need approval)

| Token | Value | Reason |
|---|---|---|
| `color.border.strong` | `#8A8270` | Form inputs and other controls must reach **3:1** non-text contrast (WCAG 1.4.11). `#E5E1D8` is only 1.30:1 on white, so it stays decorative only. |
| `color.focus.ring` | `#315FAA`, 2 px + 2 px offset | Visible focus (WCAG 2.4.7 / 2.4.11). |
| `color.text.on-accent` | `#FFFFFF` | Text on primary buttons. |
| Dark theme | not defined yet | Future; status tokens will get their own dark values. |

### 3.4 Measured contrast (computed with the WCAG 2.x formula, 2026-12-03)

| Pair | Ratio | AA normal text (4.5) |
|---|---|---|
| Primary text on canvas | 11.37 | Pass |
| Primary text on surface | 12.29 | Pass |
| Secondary text on surface | 4.68 | Pass |
| **Secondary text on canvas** | **4.33** | **Fails for normal text** (passes for large text ≥ 3:1) |
| Primary blue on surface | 6.27 | Pass |
| Primary blue on canvas | 5.80 | Pass |
| White on primary blue | 6.27 | Pass |
| Primary blue on soft blue | 5.42 | Pass |
| Completed fg/bg | 5.86 | Pass |
| Pending fg/bg | 5.98 | Pass |
| Missed fg/bg | 5.82 | Pass |
| In progress `#795600` on proposed `#FFE7A3` | 5.47 | Pass |
| Canceled `#A82A35` on proposed `#F6EDED` | 5.99 | Pass |
| Border `#E5E1D8` on surface (non-text) | 1.30 | Fails 3:1, decorative use only |
| Proposed strong border `#8A8270` on surface / canvas | 3.81 / 3.53 | Pass 3:1 |

**Open decision (D-DS-1):** secondary text on the beige canvas is 4.33:1. Options: (a) only use
secondary text on white surfaces; (b) darken secondary text to around `#5F6B7B` (to be computed and
approved). Recommendation: (b), which keeps the look and passes everywhere.

## 4. Typography (proposed)

- Latin: **Inter** (SIL OFL 1.1). Hebrew: **Noto Sans Hebrew** (OFL). Arabic: **Noto Sans Arabic** (OFL).
- Fonts are **self-hosted** (no Google Fonts CDN at runtime) for privacy and offline use.
- Scale (rem): 0.75 / 0.875 / 1 (base 16 px) / 1.125 / 1.25 / 1.5 / 1.875 / 2.25.
- Line height 1.5 for body; Arabic and Hebrew may need 1.6 (verify visually).
- Numbers in calendars use tabular figures.

## 5. Spacing, radius, elevation (proposed)

- Spacing scale: 4 px base (`0, 1=4, 2=8, 3=12, 4=16, 6=24, 8=32, 12=48, 16=64`).
- Radius: `sm 6px`, `md 10px`, `lg 14px`, `full`.
- Elevation: very soft warm shadows (`0 1px 2px rgb(38 54 74 / 0.06)` …); prefer borders over shadows.
- Motion: 150–250 ms ease-out; respect `prefers-reduced-motion`.

## 6. Layout and responsiveness

- Breakpoints (Tailwind defaults): `sm 640`, `md 768`, `lg 1024`, `xl 1280`, `2xl 1536`.
- Desktop: left navigation rail (mirrors to the right in RTL) and content area.
- Mobile: bottom navigation for the 5 most-used screens and a "More" menu for the rest.
- Calendar on narrow screens defaults to day or agenda view.
- Touch targets at least 24×24 CSS px (WCAG 2.5.8), 44×44 preferred.

## 7. ASTA floating button

- Fixed position, **bottom-right**, on all primary screens (R-091).
- 56 px circular button, `color.accent.primary` with a white icon, visible focus ring, accessible
  name "Open ASTA assistant" (localized).
- Must not cover critical content: pages reserve bottom padding; on mobile it sits above bottom nav.
- Keyboard shortcut to open (proposed `Alt+A`, to be checked for conflicts with screen readers and browsers).
- Opens a side panel on desktop and a full-height sheet on mobile.
- Recording state shows a visible indicator with a text label ("Listening…") and stop control (R-153).
- **RTL (open decision D-DS-2):** the brief says bottom-right. Proposal: keep **physical bottom-right**
  in all languages for brand consistency, implemented with physical (not logical) positioning on
  purpose and documented as such. Alternative: mirror to bottom-left in RTL.

## 8. Accessibility (WCAG 2.2 AA)

- Contrast: 4.5:1 text, 3:1 large text and UI components (see §3.4).
- Full keyboard operation, logical tab order, skip link, no keyboard traps.
- Drag-and-drop always has a keyboard and button alternative (WCAG 2.5.7 Dragging Movements).
- Focus not obscured by sticky headers or the ASTA button (WCAG 2.4.11).
- Live regions for streaming ASTA responses (polite) and for reminders.
- Forms: visible labels, error text linked with `aria-describedby`; no CAPTCHA-style cognitive tests (3.3.8).
- Automated checks: axe-core in Playwright; manual screen reader passes (NVDA on Windows; TalkBack later).

## 9. RTL and internationalization

- `dir="rtl"` and `lang` on `<html>` from the selected locale (he, ar).
- Use CSS **logical properties** (`ms-`, `me-`, `ps-`, `pe-`, `start`, `end`) everywhere except
  the documented exceptions (ASTA button position).
- Icons with direction (arrows, chevrons) mirror in RTL; clocks, checkmarks and media icons do not.
- FullCalendar `direction: 'rtl'` and locale packs; verify time-grid layout in Hebrew and Arabic.
- Dates and times through `Intl` APIs; locale-aware week start; Hebrew and Hijri calendar display
  is a future option.
- Mixed-direction text (Hebrew with English course codes) uses `dir="auto"` and bidi isolation.

## 10. Components (planned, shadcn/ui based)

App shell, navigation rail, top bar, ASTA FAB and panel, status badge, priority indicator,
category chip, task row, task card, work-session block, event block, deadline marker, conflict
warning, free-time block, inbox item card (approve/edit/reject), note editor, document viewer,
integration card, memory item, stat card, chart (accessible with a table fallback), empty states,
toasts and reminders, confirmation dialog (used for all important ASTA actions).

## 11. Change process

Design changes go through the **ux-ui-designer** agent and the `time-manger-design` skill
(see `docs/DEVELOPMENT_AGENTS.md`): change tokens centrally, update this document, run visual and
accessibility tests, and get owner approval for any change to approved values.
