# Home rework: three suggestions (mockups only)

Owner's request: Home should show the event you are in right now ("when I'm at work, it should be in work"). It should
keep some features, be easier to use, and take its color from the current event. These are mockups only; the app has
not changed. Open `index.html?design=a|b|c&theme=work|study|none` (`&lang=he` for Hebrew), or
`compare.html?design=a|b|c` for Work vs Study vs no event side by side. They use the "Tinted blocks" category colors,
which are still waiting for approval.

## What Home has today, and what to do with it

| Today (top to bottom) | Suggestion |
|---|---|
| Blue greeting banner ("Good afternoon", N to do · N events) | **Merge** into the "Now" area: the greeting becomes one short line, the color goes to the current event. |
| Week / month / quarter switch | **Cut** from Home. Move it to a small "This week" tile; longer ranges belong in a future Insights page. |
| "Did it happen?" check-in | **Keep**, but show it only when there is something to answer (it already hides itself when empty). |
| To do today (full list) | **Keep, shorten** to "Today's key tasks" (the 3 most important) with a link to all tasks. |
| Today's agenda (list of events) | **Merge** into "Now" + "Next" (A, C) or the day timeline (B). |
| Two numbers: done, missed sessions | **Keep** as a small "This week" tile (plus focused time). |
| Quick add | **Keep** (it is the fastest way in). |
| Full Notes list | **Cut** from Home. Notes keep their own page and stay in ASTA. |
| Planned vs done chart | **Cut** from Home; move it with the period switch to Insights. |
| (missing) per-category time | The API already computes it; show it on Insights, not on Home. |

## What all three designs share

- **Now**: the event happening now, e.g. "Now: Work · until 17:00", with time left and its **Get ready** tasks
  (the linked tasks, with a progress bar and checkboxes).
- **Next**: the next event, with its own ready state ("0/1 ready").
- **Today's key tasks**: three tasks with a one-tap Done, and their category chip.
- **Theme follows the event**: the wallpaper glow, the selected tab, the ASTA button and the "Now" area take the current
  event's category color. With no event right now, the page keeps the calm default blue and says what's next.
- **Readable whatever the color**: text on colored areas is white only on the dark category colors (all of them
  have at least 4.5:1 contrast with white); everything else stays dark ink on light glass, so long text never sits on
  the tint. Color is never the only clue: each category also has an icon and its name.
- Glass look, right-to-left (Hebrew/Arabic) and phone size are supported.

## The three designs

| Design | What it is | Good | Bad |
|---|---|---|---|
| **A. Now card** ★ | One big card in the event's color at the top: title, time bar, and the Get ready checklist inside it. Next, key tasks, Quick add and the week numbers below or beside it. | The clearest answer to "what am I doing now and am I ready?". Strongest theme effect; one glance is enough. | The big colored card is bold; on a busy day it pushes the tasks lower on a phone. |
| **B. Day timeline** | The day as a short line of colored blocks (past dimmed, now filled), with a "Now" panel and key tasks beside it. Today / Tomorrow / This week chips on top. | Best overview of the whole day; easy to see gaps. | Repeats what the Calendar already shows; the checklist is one step further from the top on a phone. |
| **C. Calm band** | A greeting, then a slim tinted band "Now: Work · until 17:00" with a progress ring; small tiles below (Get ready, key tasks, next, Quick add, this week). | The calmest; the theme is a light tint, not a big block. Tiles are easy to rearrange later. | The "now" signal is weaker; more small boxes to scan. |

**Recommendation: A (Now card).** It does exactly what was asked (be "in work" when you're at work) and puts the
Get ready list where it's needed. If it feels too strong, C uses the same parts in a quieter way.

## Screens (`screens/`)

| Screen | File |
|---|---|
| A · desktop (Work) | `a-desktop-en-work.png` |
| A · phone (Work) | `a-phone-en-work.png` |
| A · phone, Hebrew (Work) | `a-phone-he-work.png` |
| A · desktop, Hebrew (Study) | `a-desktop-he-study.png` |
| A · Work vs Study vs no event | `a-compare-work-study-none.png` |
| B · desktop / phone (Work) | `b-desktop-en-work.png`, `b-phone-en-work.png` |
| B · Work vs Study vs no event | `b-compare-work-study-none.png` |
| C · desktop / phone (Work) | `c-desktop-en-work.png`, `c-phone-en-work.png` |
| C · Work vs Study vs no event | `c-compare-work-study-none.png` |

## Needed to build it

- A "now" lookup (the event happening now and the next one) from the calendar feed. No new API is needed: the feed
  already has events with `linked_total`/`linked_done`, and the tasks list filters by `event_id`.
- The category colors (Tinted blocks) approved and turned into tokens, so a page theme can be set from a category.
