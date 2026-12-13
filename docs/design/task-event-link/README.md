# Linking a task to a calendar event: suggestions (mockups only)

Owner's request: when a task belongs to an event, a button in New task / Edit task links it to one of the events you already have.
These are mockups only; nothing in the app has changed. Open `index.html?screen=<name>` (`&lang=he` for Hebrew).
They use the "Tinted blocks" category colors, which are still waiting for approval.

## What exists today

- **No task–event link at all.** A task can have a parent task (subtasks), and each work session belongs to one task.
- **Events** can repeat, can be canceled, and have a per-occurrence "did it happen?" answer.
- **Reminders** can point at a task or an event.
- **ASTA inbox** proposals are each one task, event or note. An email that yields both a task and an event only shares the same source; they are not linked.
- **Imports and calendar feeds** only make events.

## Walk-through (shared by all options)

- **To link a task**: open *New task* or *Edit task* and tap **Link to event**. The picker opens (02).
  - Type to search, or use the filters: next 7 days, this month, pick dates, or a category.
  - Events you linked recently are on top, then upcoming events grouped by day. Each row shows how many tasks it already has.
  - If the event doesn't exist yet, tap **New event for this task**.
  - Pick one and tap **Link**.
- **Back in the task (01)**: the event shows as a colored box with **Change** and **Unlink**. Three smart options are pre-ticked from Settings:
  - the deadline before the event (for example 1 hour before → due Mon 09:00);
  - a reminder before the event if the task isn't done;
  - the task takes the event's category and color (you can pick another).
- **On the Tasks board (03)**: the card shows a chip with the event's name and time. Tap it to see the event and its other tasks, or open it in the calendar.
- **On the calendar (04/05)**: the block shows a small badge (🔗1, or 1/3 done). Tap the block to see its linked tasks and open any of them.
  **Add task for this event** creates a task already linked; **Link a task** links an existing one.
- **ASTA (07)**: when a suggested task is about one of your events, ASTA links it and sets the deadline before it.
  You can change or unlink before approving. For an email about a new appointment, one approval can add the event and its linked to-do.
- **When the event moves (08)**: you're asked whether to move the deadline too (recommended), keep it, or unlink.
  If it's canceled or deleted: keep the tasks (unlinked) or cancel them too. Tasks are never deleted without asking.
- **To unlink**: tap **Unlink** in the task, or in the event's list. The task keeps its deadline and color.
- **Settings (09)**: the defaults for all of the above, each with an on/off switch or a list.

## The three options

| Option | What it is | Good | Bad |
|---|---|---|---|
| **A. Simple link** (04) | A task links to one event; an event can have many tasks. The block shows 🔗 and a count; the event popup lists its tasks. | Easiest to understand and build; covers most cases ("slides for the meeting"). | The event side is just a list: no sense of "am I ready?", and nothing for repeating events. |
| **B. Event checklist** (05) ★ | Same link as A, but the event shows its tasks as a **Get ready** checklist with progress (1/3 done). You add to-dos right in the event. The "not ready" reminder fires only when something is left. For a repeating event, the checklist can repeat every week. | Matches how people prepare for meetings, exams and trips; the progress badge on the calendar shows at a glance what still needs doing. | A bit more to build (progress, repeat per occurrence); one more panel to learn. |
| **C. Several events per task** (06) | One task can link to many events (for example "Study for the exam" → 2 lectures + the exam); you choose which event sets the deadline. | Most flexible for study and long projects. | Harder to understand and show ("3 events"); moving one event makes the deadline rules confusing; most tasks only need one event. |

**Recommendation: B (Event checklist).** It uses the simple one-event-per-task link from A, so it stays easy, and adds the readiness view people actually want.
Cases like C can be covered by linking the task to the main event (the exam) and using work sessions for the lectures.

## Backend change needed

- Add an optional `event_id` on a task, plus `event_occurrence_start` for repeating events. Delete or cancel follows the user's choice.
- Return the linked tasks with each event, and the linked-task count in the calendar feed.
- New settings (deadline offset, reminder, move/cancel rules).
- Let ASTA inbox proposals carry a link: an existing event id, or "the event proposed in the same approval".
- For option C only: a separate task–event link table instead of `event_id`.

## Screens (`screens/`)

| # | Screen | Desktop | Phone |
|---|---|---|---|
| 01 | Task dialog with linked event + smart options | `01-task-dialog-desktop-en.png` | `01-task-dialog-phone-en.png` |
| 02 | Event picker | `02-picker-desktop-en.png` | `02-picker-phone-en.png`, `02-picker-phone-he.png` |
| 03 | Tasks board: event chip on cards | `03-board-desktop-en.png` | `03-board-phone-en.png` |
| 04 | Option A: simple link | `04-option-a-desktop-en.png` | `04-option-a-phone-en.png` |
| 05 | Option B: event checklist ★ | `05-option-b-desktop-en.png` | `05-option-b-phone-en.png` |
| 06 | Option C: several events per task | `06-option-c-desktop-en.png` | `06-option-c-phone-en.png` |
| 07 | ASTA suggestion linked to an event | `07-asta-desktop-en.png` | `07-asta-phone-en.png` |
| 08 | When a linked event moves | `08-event-moved-desktop-en.png` | `08-event-moved-phone-en.png` |
| 09 | Settings: smart options | `09-settings-desktop-en.png` | `09-settings-phone-en.png` |
