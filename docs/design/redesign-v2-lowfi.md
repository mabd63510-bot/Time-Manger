# Redesign v2: low-fidelity plan (draft for the owner)

Status: proposal. Nothing is built. Numbers match the wireframes shown in the session.

## Step 1: Dashboard merged with analytics
1. Range switch (This week, Month, 3 months): changes every number and chart on the page.
2. Four summary tiles (tasks done, focus time, missed sessions, on-time rate): click a tile to open the matching list (for example missed sessions). A missed session never marks a deadline as missed.
3. Today's agenda: events and work sessions of today; click an item to edit it.
4. Due soon: deadlines in the next 7 days, color plus icon plus label; click to open the task.
5. Planned vs done per day (bars): shows planned minutes and finished minutes; click a bar to list that day's tasks.
6. Time by category (ring): completed minutes per category; click a slice to filter tasks.
7. Completion trend (line): finished tasks over the chosen range.
8. Best focus hours (heat map): which weekdays and hours you actually finish work.
9. Quick add: type a task, Enter saves it; understands "tomorrow", "Friday".
10. AI Inbox pill: number of proposals waiting; click to open the inbox.
Every chart has a "Table" toggle (accessibility) and uses color plus label, never color alone.
The Analytics menu item is removed; the old address redirects to the dashboard.

## Step 2: Calendar, edit an existing event
1. Click an event: opens the edit panel (keyboard: Enter on a focused event).
2. Edit panel (side panel on desktop, bottom sheet on mobile).
3. Title: editable.
4. Date, start and end: editable; shows a warning if it overlaps something and asks before saving.
5. All day, Fixed: fixed events are never moved by the scheduler.
6. Save: stores the changes.
7. Cancel event: keeps the event, greyed out and marked canceled, with Undo; reminders stop.
8. Delete: removes it permanently after a confirmation.
Work sessions get the same panel plus status buttons (Start, Complete, Cancel).

## Step 3: New task, simpler
1. One field: what to do (required).
2. Deadline chips: Today, Tomorrow, Next week, Pick date.
3. More options (collapsed): description, type, priority, category, estimated minutes, repeat.
4. Cancel: closes without saving.
5. Save: Enter also saves. Optional "Save and add another".

## Step 4: Menu
1. Dashboard now includes analytics.
2. Integrations and Personal memory move into Settings; the main menu keeps Dashboard, Calendar, Tasks, AI Inbox, Notes, Documents, Settings.

## Step 5: Settings structure (recommended)
1. Search settings box on top.
2. Profile (the "personal file"): name, role (student, employee, other), time zone, week start, work days and hours, and a summary "What ASTA knows about me" that opens Personal memory.
3. General: language, theme, notifications, calendar slot length, buffer between sessions, first-run setup again.
4. Connections: calendar feeds, web pages, WhatsApp/Telegram exports, Google/Microsoft/Notion/Moodle (needs login), each with a status badge.
5. AI and memory: AI provider, voice input, Personal memory list (view, edit, delete, export).
6. Data and privacy: export, backup, restore, activity log, and a separate red "Delete all data" area.
7. About: version, licenses, check for updates.
Mobile: a list of sections, tap to open one.
