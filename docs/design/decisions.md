# Desktop and web app: design decisions log

Short records of choices made while the owner was away, so they can be checked and changed later.
Phone decisions are kept separately in `docs/phone/decisions.md`.

## W-1 · 2026-12-15 · Calendar hours: 06:00 to 24:00

The owner asked for the calendar to run "from 6 am to 12 pm". Read as **06:00 to 24:00 (the end of the
day)**, because 12 pm is noon and a calendar that stops at noon makes no sense for an evening gym slot.

- Day and week views (desktop and phone) always show 06:00–24:00; they no longer stretch to the work
  hours or to the earliest item.
- Items that end before 06:00 are not lost: a **"Before 6:00"** strip above the grid lists them for the
  days shown; each opens the item, like clicking a block. An item that starts before 06:00 and ends after
  it shows from 06:00 (cut at the top) and is also listed in the strip.
- Month and list views are not affected.

## W-2 · 2026-12-15 · The whole app takes the color of the current event's category

- The event "happening now": a timed, not canceled event with start ≤ now < end. When several overlap,
  the one that **started last** wins (a meeting inside a long work block colors the app while it runs).
- That event's category color sets the accent: wallpaper glow, selected menu item, header, buttons and
  the ASTA button. No event, or an event with no category, keeps the calm blue.
- Settings → General → "Color the app with the current event" turns it off (stored on this device).
- The color is remembered until the next change, so a reload starts in the right color (no blue flash);
  the change between colors fades.

## W-3 · 2026-12-15 · Analytics and Notes pages removed

- **Analytics:** the page is gone; Home's This week tile keeps its two numbers, and its "More numbers"
  button opens the same week / month / 3 months numbers and the planned-vs-done chart right on Home.
- **Notes:** the page is gone; Home has a **Quick note** box (type and save; the first line is the title),
  the last few notes with search, and open / edit / delete. Folder, tags and pin are in the full note
  window ("Full note"). The notes backend and ASTA's note features are unchanged, so existing notes stay.
  The folder and tag filters of the old page are not on Home (search still finds words in notes).
- Old addresses `/analytics` and `/notes` open Home.
