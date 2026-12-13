# ADR-0018: Tasks linked to an event are done during it and live in the event, not on the calendar grid

- **Status:** Accepted (owner request, 2026-12-13). The work-session rule below was decided on the owner's behalf.
- **Date:** 2026-12-13

## Context
The owner: when a task is linked to an event, it is meant to be finished during that event. They do not want such tasks
drawn on the calendar on their own ("floating over"); they want to see them in the event's details and on the Tasks page.
Until now a linked task was due one hour before the event started, and its deadline marker and work sessions were drawn on
the calendar next to the event.

## Decision
1. **Deadline.** A new preference `link_deadline_anchor` (`end` | `start`) with `link_deadline_minutes` counted back
   from it. The default is `end` + 0: a linked task is due when the event ends. "When it starts" and "15 min / 1 h / 3 h /
   1 day / 2 days before it starts" stay available for prep tasks. Migration 0011 moves settings that were still at the
   old default (60 minutes before the start) to the new default; other chosen values keep counting from the start.
2. **Calendar.** `GET /calendar` no longer returns a deadline item for a linked task. The event block stands for its
   tasks with its done/total badge, and the event details show them in the "Get ready" checklist. The Tasks page lists
   them as before, with the event chip. Unlinking a task brings its deadline marker back.
3. **Work sessions of a linked task** (decided on the owner's behalf):
   - A session that lies completely inside the linked occurrence is not drawn. The event already shows that time, and
     the session would sit on top of it. It still exists, still counts in analytics and can be opened from the task.
     It is also left out of the calendar's conflict list, because overlapping its own event is expected.
   - A session at any other time (for example "prepare the slides" the evening before) is drawn as usual. It is real time
     you reserved; hiding it would make that time look free and invite double booking.
   - Creating a session inside its own event still asks "Schedule anyway?", like any overlap with a fixed event. This is
     unchanged for now and is listed as an open item.

## Consequences
- The calendar shows fewer items; the event badge is the only calendar sign of linked tasks.
- A linked task whose event is outside the visible range shows nowhere on the calendar, by design. It is still on the
  Tasks page and in the event's details.
- If only an event's end moves (its start stays the same), the move prompt does not appear, so tasks due at the old end
  keep that deadline. This is an open item.
