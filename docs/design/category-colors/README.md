# Category colors: 3 suggestions (mockups only)

Owner's request: a color that tells which kind of event or task it is (Work, Study, …), on both the desktop app and the phone.
These pages are mockups only; nothing in the app has changed yet.

## How it works today

- Every category already has one of 8 colors (`category-1..8` in `packages/design-tokens`), picked in **Settings → Categories**.
- Tasks show a small grey-ish chip with the category name. The color is used only in that chip.
- The **calendar ignores categories**: blocks are colored by status (event, work session, done, missed).
  The calendar feed sends only the category *name*, not its color, so this needs a small backend change for any suggestion.
- Inbox (ASTA) suggestions have no category yet.

## What is shared by all three

- **Color + icon + name**: every category also gets an icon (book, briefcase, heart, house…), so color is never the only clue (color-blind safe).
- **Settings** (`4-settings-colors.html`): 8 preset colors that stay readable on the glass look (text ≥ 4.5:1) and never look like a status color.
  Sensible defaults: Study violet, Work teal, Personal magenta, Home copper. A live preview shows the color on a task, a calendar block, Home, the ASTA inbox and the Flip 8 cover screen.
- **No category**: always grey with a dashed line, so it looks "unsorted", not like another category.
- **Right to left**: the color edge sits on the start side (right in Hebrew/Arabic); times stay left-to-right.
- Status stays visible on its own: missed is red with a badge, done is a green tick, work sessions are striped or dashed, deadlines are thin flag markers.

## The three suggestions

| # | Name | Looks like | Good | Bad |
|---|------|------------|------|-----|
| 1 | Colored edge | A thick colored stripe on the start side of every task card and calendar block, plus the category icon. Blocks stay white. | Calm, keeps today's look; status and category never fight; works in every view. | The color is a thin line, so a busy week is less "colorful" at a glance. |
| 2 | Tinted blocks | Calendar blocks are filled with the category's light color; task cards get a tinted top band and a solid category chip. Status becomes an icon (clock = work session, flag = deadline, tick = done). | Strongest at a glance: you see "a purple study week" instantly, like Google/Outlook calendars. | Busiest look; status depends on small icons; with many categories it can feel loud. |
| 3 | Dot + legend | Blocks keep today's status colors; each item gets a small colored icon dot. A legend row of categories doubles as a show/hide filter, and the day strip shows tiny colored bars for each day's mix. | Most useful: hide Home or Work with one tap; the day strip previews the week's mix. Least change to status colors. | The color is small (a dot), so it is the weakest at a glance; adds one more row on screen. |

## Files

- `1-color-edge.html`, `2-tinted-blocks.html`, `3-dot-legend.html`: open with `?view=tasks` or `?view=calendar`, add `&lang=he` for Hebrew.
- `4-settings-colors.html`: the Settings palette and preview (`?lang=he` for Hebrew).
- `screens/`: PNG screenshots at desktop (1440×900) and phone (390×844) size.
- `kit.js`, `base.css`, `colors.css`: shared sample data and styles for the mockups (not app code).
