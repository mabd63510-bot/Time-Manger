# @time-manger/design-tokens

The **only** place in the codebase where color hex values may appear. Owned by the
`ux-ui-designer` agent. Reference: `docs/DESIGN_SYSTEM.md`.

## Contract (stable names — components depend on these)

### Files
| Import | Content |
|---|---|
| `@time-manger/design-tokens/tokens.css` | `:root` CSS custom properties with the raw values (`--tm-*`) |
| `@time-manger/design-tokens/theme.css` | Tailwind v4 `@theme inline` block mapping utilities to the `--tm-*` variables |
| `@time-manger/design-tokens` (TS) | `taskStatuses`, `statusMeta`, `contrastRatio()`, token value maps for tests |

### Tailwind utility names (from `theme.css`)
| Purpose | Utility examples | Variable |
|---|---|---|
| App background (warm beige) | `bg-canvas` | `--tm-color-bg-canvas` |
| Surface (white) | `bg-surface` | `--tm-color-bg-surface` |
| Decorative border | `border-subtle` | `--tm-color-border-subtle` |
| Control border (3:1) | `border-strong` | `--tm-color-border-strong` |
| Primary blue | `bg-accent`, `text-accent`, `border-accent` | `--tm-color-accent` |
| Soft blue | `bg-accent-soft` | `--tm-color-accent-soft` |
| Text on blue | `text-on-accent` | `--tm-color-text-on-accent` |
| Primary text | `text-ink` | `--tm-color-text-primary` |
| Secondary text (**only on white surfaces**) | `text-ink-muted` | `--tm-color-text-secondary` |
| Focus ring | `ring-focus`, `outline-focus` | `--tm-color-focus` |
| Status fg / bg | `text-status-completed`, `bg-status-completed-soft` (same for `pending`, `in-progress`, `missed`, `canceled`, `event`) | `--tm-status-<name>-fg` / `--tm-status-<name>-bg` |

Fonts: `font-sans` = Inter, then Noto Sans Hebrew, Noto Sans Arabic, system-ui.
Radius: `rounded-sm` 6px, `rounded-md` 10px, `rounded-lg` 14px. Shadow: `shadow-soft`.

### TypeScript
```ts
type TaskStatus = "pending" | "in_progress" | "completed" | "missed" | "canceled";
type StatusKey = TaskStatus | "event";
statusMeta[key] = { cssKey: "in-progress", icon: "CircleDot", labelKey: "status.in_progress" }
```
`icon` is a Lucide React component name. Labels are i18n keys.
