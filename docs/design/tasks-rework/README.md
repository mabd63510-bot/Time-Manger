# Tasks page rework: four suggestions (2026-12-13)

Owner request: "i want to rework the tasks page show me some suggtions". These are mockups only. Nothing in the app
changed. Each one uses the clear-glass look, works in Hebrew (right to left) and at phone size, and follows the same
day rule.

## What is weak in today's Tasks page
- The day arrows only filter Done and Canceled. Every open task shows on every day, so a task for 14/12 also shows
  on 13/12 and 15/12 (bug found 2026-12-13).
- Each card has up to seven buttons (Start, Complete, Cancel task, Suggest work sessions, Edit, Delete, Details). On a
  phone, one task fills about a third of the screen.
- The Filters card takes a full row for two drop-downs. Done and Canceled are mostly empty space on desktop.
- A task that was not done in time ("missed") appears under "Canceled", which reads as if you canceled it.
- Work sessions, estimates and categories are hidden in Details. Overdue and undated tasks have no place of their own.
- Adding a task always opens a dialog; there is no quick one-line add.

## The day rule (in all four)
- A task belongs to the day of its deadline, in your time zone (00:00–23:59). A task due 14/12 at 00:30 or at 23:59
  is a 14/12 task, and only there.
- It also shows on each day it has a planned work session, marked with the session time.
- Today also shows **Overdue** (open, past its deadline) and **No date** sections, so nothing gets lost. Other days
  show only their own tasks.
- Tasks have no start date, only a deadline. So a task spans several days only through its work sessions; it is not
  repeated on every day up to the deadline.

## The four suggestions

| # | Name | What it is | Good for | Downside |
|---|---|---|---|---|
| 1 | Day list | One scrolling list: Overdue, Today, No date, Tomorrow, Upcoming (by day). Slim rows with a round tick box; all actions move to a detail panel (desktop) or sheet (phone). One-line quick add: "Physics quiz Tuesday 9:00 #Study !high". | Fastest to read and to add; the most familiar (like Todoist or Things). Fixes the day bug in the most visible way. | Little sense of how full a day is; a long Upcoming list needs scrolling. |
| 2 | Week planner | A "To plan" column (Overdue and No date) next to the week's days, each with its tasks, session blocks and a load bar of planned hours. Drag a card to another day and choose: move the deadline, or plan a session there. Phone: a day strip with counts, and "Move to…" instead of dragging. | Planning the week and balancing busy days; sessions and deadlines in one view. | Densest layout; narrow columns cut long titles; dragging is awkward on a phone. |
| 3 | Focus | "Now": the top 3 tasks with the reason each was picked (overdue, session soon, due today), a big Start focus timer, and your day as a progress ring and timeline. The rest is folded: Later today, This week, No date. An ASTA hint offers to plan free time (it still asks first). | Days with too much to do; low stress; works well with ASTA. | Hides the full list behind a tap; you have to trust how the top 3 are picked. |
| 4 | Better day board | Today's board, kept but fixed: a day strip with counts, Overdue and No date strips on Today, real per-day columns (To do / In progress / Done), compact cards with one main button and the rest under ⋯; canceled and missed are folded into one line. | Closest to what you use now (least to relearn); shows progress through the day. | Still three columns of mostly empty space on quiet days; less planning help than 2 or 3. |

## Screenshots (`screens/`)
Desktop 1440×900 and phone 390×844, English and Hebrew:

| # | Desktop | Phone |
|---|---|---|
| 1 | `1-day-list-desktop-en.jpg`, `1-day-list-desktop-he.jpg` | `1-day-list-phone-en.jpg`, `1-day-list-phone-he.jpg` |
| 2 | `2-week-planner-desktop-en.jpg`, `2-week-planner-desktop-he.jpg` | `2-week-planner-phone-en.jpg`, `2-week-planner-phone-he.jpg` |
| 3 | `3-focus-desktop-en.jpg`, `3-focus-desktop-he.jpg` | `3-focus-phone-en.jpg`, `3-focus-phone-he.jpg` |
| 4 | `4-day-board-desktop-en.jpg`, `4-day-board-desktop-he.jpg` | `4-day-board-phone-en.jpg`, `4-day-board-phone-he.jpg` |

## Open the mockups
They use JavaScript modules, so open them through a local web server, not by double-clicking:
`python -m http.server 8790` in this folder, then `http://127.0.0.1:8790/1-day-list.html` (add `?lang=he` for
Hebrew). Make the window narrower than 768 px to see the phone layout.

Files: `shared.css` (the app's colours and glass layer), `shared.js` (sample tasks, the day rule, the app frame),
one HTML file per suggestion, `fonts/` (the app's Inter and Noto Sans Hebrew).
