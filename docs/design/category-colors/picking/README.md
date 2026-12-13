# Where you pick a category (and so its color): "Tinted blocks" style

Mockups only; no app code has changed. Open `index.html?screen=<name>` (add `&lang=he` for Hebrew).
Screenshots are in `screens/` at desktop (1440×900) and phone (390×844) size.

## How it is today

| Place | Today |
|---|---|
| New / Edit task | A plain "Category" dropdown with names only (no color, no icon). |
| New / Edit event | Events **do** have a category, with the same plain dropdown. |
| Calendar | Ignores the category; the feed sends only the category *name*, not its color. |
| ASTA inbox | A suggested task may carry a category name, matched to an existing category on approval. Events from the inbox have no category, and you cannot pick one before approving. |
| Imports / calendar feeds | No category. |
| Settings → Categories | Add, edit (name + color), delete. Deleted categories leave their items uncategorized. No icon choice, no reordering. |

## Walk-through

- **To color a new task**: in *New task*, tap one of the colored chips under "Category" (01).
  If the right one is missing, tap **+ New category**, type a name, pick one of 8 colors and an icon, then **Add and pick**.
- **To change a task's color later**: open *Edit task* and tap another chip; the preview shows the result (02).
  Or, faster, use the card's **⋯ → Category ▸** menu and pick one (04).
- **To color an event**: *New event* and *Edit event* use the same chips, with a calendar-block preview (03).
  Or tap the block in the calendar and pick a chip in the small popup (05).
- **ASTA suggestions**: each suggestion shows ASTA's guess (sparkle icon). Tap **Change** to see the chips, then **Approve** (06).
  With no guess, it says "No category yet"; you can still approve and it stays grey.
- **Settings → Categories**: **Edit** a row to rename it and change its color or icon; drag **⋮⋮** to reorder (07).
  **Delete** asks what happens to its items: move them to another category (they take its color), or leave them grey (08).
- **Result**: the task card turns that category's color on the Tasks board (09). Calendar blocks are filled with it (10). A toast offers **Undo**.

## Screens

| # | Screen | Desktop | Phone |
|---|---|---|---|
| 01 | New task + new category | `01-task-new-desktop-en.png` | `01-task-new-phone-en.png`, `01-task-new-phone-he.png` |
| 02 | Edit task | `02-task-edit-desktop-en.png` | `02-task-edit-phone-en.png` |
| 03 | New event | `03-event-desktop-en.png` | `03-event-phone-en.png` |
| 04 | Task card ⋯ → Category | `04-quick-task-desktop-en.png` | `04-quick-task-phone-en.png` |
| 05 | Tap a calendar block | `05-quick-calendar-desktop-en.png` | `05-quick-calendar-phone-en.png`, `05-quick-calendar-phone-he.png` |
| 06 | ASTA inbox | `06-inbox-desktop-en.png` | `06-inbox-phone-en.png` |
| 07 | Settings: rename, color, icon, order | `07-settings-desktop-en.png` | `07-settings-phone-en.png` |
| 08 | Settings: delete a category | `08-settings-delete-desktop-en.png` | `08-settings-delete-phone-en.png` |
| 09 | Result on the Tasks board | `09-result-tasks-desktop-en.png` | `09-result-tasks-phone-en.png` |
| 10 | Result in the calendar | `10-result-calendar-desktop-en.png` | `10-result-calendar-phone-en.png` |

## Backend changes this needs

- The calendar feed (`CalendarItem`) must send the category id and color.
- Category needs an order field and a working icon choice.
- Deleting a category needs an optional "move items to" target.
- Inbox event suggestions need a category field.
- Approving an inbox item must accept a chosen category id.
- Events already have a category, so no change is needed for that.
