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

### 3.3 Proposed additions (approved under D-4, decided on the owner's behalf 2026-12-05)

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

**Decision D-2 (D-DS-1), decided on the owner's behalf (2026-12-05):** the owner's exact value
`#697586` (MASTER_BRIEF §4) is **kept unchanged**. Secondary text on the beige canvas is 4.33:1, so the
**usage rule** is: normal-size secondary text (under 18.66 px bold / 24 px regular) goes only on white
surfaces (4.68:1). On beige, use it only for large text (4.33 passes 3:1), or use `color.text.primary`
(11.37:1) instead. Any future darker value needs the owner's explicit approval. The token test
"D-2" in `packages/design-tokens/src/tokens.test.ts` guards the value and both ratios.

**Decision D-4, decided on the owner's behalf (2026-12-05):** the proposed values in-progress bg
`#FFE7A3`, canceled bg `#F6EDED` and strong border `#8A8270` (plus focus ring and on-accent white in
§3.3) are **approved** as the recommended values. Changing them again needs the owner's approval.

### 3.5 Phase 2 semantic tokens (light theme; no dark theme is defined yet)

Added 2026-12-05. Source: `tokens.css`; Tailwind names in `theme.css` (text utility `text-<name>`,
soft background `bg-<name>-soft`). Values below marked "alias" reuse another token where the meaning
matches. These are **proposed** values (new, not owner-approved hex). Every pair is tested from
`tokens.css` (text pairs >= 4.5:1; borders, dots and chart marks >= 3:1 on white). Every state is shown
as color + Lucide icon + text label (see `*Meta` exports in `src/index.ts`).

| Group | Token (Tailwind) | fg / bg | Ratio | Notes |
|---|---|---|---|---|
| Neutral | `neutral`, `neutral-warm` | `#455064`/`#ECEEF2`; `#5C5444`/`#F0EBDD` | 6.99; 6.28 | Off, unclassified, task and note kinds |
| Category 1 violet | `category-1` | `#6B3FA0`/`#EFE8F8` | 6.18 | |
| Category 2 teal | `category-2` | `#0F6B6B`/`#DDF2F0` | 5.41 | |
| Category 3 magenta | `category-3` | `#A3246B`/`#FBE6F1` | 5.85 | |
| Category 4 copper | `category-4` | `#8A4B1F`/`#F7E9DD` | 5.68 | |
| Category 5 cyan | `category-5` | `#0B6478`/`#DDF1F6` | 5.79 | |
| Category 6 slate | `category-6` | `#4A5568`/`#EAEDF2` | 6.41 | |
| Category 7 olive | `category-7` | `#5A6B12`/`#EFF3D6` | 5.21 | |
| Category 8 khaki | `category-8` | `#6E5A3A`/`#F1EBDD` | 5.54 | |
| Inbox state | `inbox-pending-review` / `-approved` / `-rejected` / `-unclassified` | alias pending / completed / canceled / neutral | 5.98 / 5.86 / 5.99 / 6.99 | |
| Inbox kind | `kind-task` / `-event` / `-note` | alias neutral / event / neutral-warm | 6.99 / 5.42 / 6.28 | Icon + label tell kinds apart |
| Reminder | `reminder-active` / `-snoozed` / `-dismissed` | alias accent on accent-soft; alias neutral-warm; `#5B6472`/`#EEF0F3` | 5.42 / 6.28 / 5.24 | |
| Untrusted marker | `untrusted`, `untrusted-border` | `#7A3E00`/`#FDEBD8`, border `#B35F00` | 7.17; border 4.61 on white, 3.96 on its bg | Imported content; also the ASTA "from imported content" warning (`asta-imported-warning`, alias) |
| ASTA confirmation | `asta-confirm`, `asta-confirm-border` | `#26364A`/`#EEF3FB`, border alias accent | 11.03; border 6.27 on white, 5.63 on bg | Important-change card |
| Recording | `recording`, `recording-dot` | `#A3201F`/`#FDECEA`, dot `#C62828` | 6.60; dot 5.62 | With Mic icon, "Listening" label, stop control; pulse stops under reduced motion |
| AI off / unavailable | `ai-off`, `ai-unavailable` | alias neutral; alias neutral-warm | 6.99 / 6.28 | App stays fully usable |
| Import job | `import-processing` / `-completed` / `-partial` / `-failed` | alias accent-soft; completed; pending; missed | 5.42 / 5.86 / 5.98 / 5.82 | `partial` exists in the API |
| Chart series | `chart-planned` / `-actual` / `-met` / `-late` / `-missed` / `-open` | alias accent; completed; completed; pending; missed; text-secondary | on white 6.27 / 6.74 / 6.74 / 6.68 / 6.89 / 4.68 | Planned vs actual; met/late/missed deadlines. Add patterns/direct labels and a data-table fallback; deadlines and sessions stay separate series |

Category hues avoid green, yellow, red and event blue, so a category is never read as a status;
categories always show the **name** as text. Category text also passes 4.5:1 on beige (5.21 to 6.96).

## 3.6 Decision log

| ID | Decision | Date | Basis |
|---|---|---|---|
| D-2 | Keep `#697586`; usage rule in §3.4 | 2026-12-05 | decided on the owner's behalf |
| D-3 | ASTA button stays physical bottom-right in LTR and RTL (§7) | 2026-12-05 | decided on the owner's behalf |
| D-4 | Proposed in-progress bg, canceled bg, strong border approved | 2026-12-05 | decided on the owner's behalf |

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
- **RTL (decision D-3 / D-DS-2, decided on the owner's behalf 2026-12-05):** keep **physical
  bottom-right** in all languages as the brief says, implemented with physical (not logical)
  positioning on purpose and documented as such. Mirroring to bottom-left in RTL was rejected.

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
