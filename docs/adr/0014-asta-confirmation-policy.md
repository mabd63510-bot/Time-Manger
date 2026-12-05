# ADR-0014: ASTA confirmation policy (tiers, taint rule, persistence)

- **Status:** Accepted (pending owner review; implements ADR-0007)
- **Date:** 2026-12-05
- **Deciders:** AI engineer, security-reviewer (review of `app/ai`, findings 1-14)

## Context
ADR-0007 says ASTA acts only through validated tools and that important changes need confirmation.
The security review found gaps: memory written from imported text lost its provenance, the taint
state was per request and trusted client history, confirmations lived in memory and hid what they
would change, and model-controlled text reached audit and SSE.

## Decision
**Tiers** (`app/ai/tools.py`): `read` runs directly; `low` (create_task, create_note, remember) runs
directly in a clean conversation; `important` (update/status/delete task, create_event, session
tools, bulk deadline move, forget_memory, delete_note) always needs confirmation.

**Taint rule.** A conversation is *tainted* once imported text, a stored-text tool result (tasks,
notes, calendar, memory) or any memory not typed by the user (origin `imported` or `asta`) has
entered it. In a tainted conversation every non-read tool needs confirmation. A confirmation carries
**all** its reasons (`important_change`, `derived_from_imported_content`) and the UI flags imported
origin. Taint is **sticky and server-side**: `ai_conversations.tainted` is keyed by a server-made id;
the client may send an id but never a flag, an unknown or forged id gets a fresh server id, and
client-supplied history without a known conversation starts tainted (it cannot be verified).

**Memory provenance.** `remember` stores `origin = imported` when the turn is tainted or when the
confirmed action was itself derived from imported content, else `asta`; the model never chooses the
origin. Both labels taint later turns that retrieve them. Only memory added or edited by the user
through the UI/API is `user`.

**Confirmation content.** Summaries resolve target titles with read-only lookups and show old and
new values (update), titles (delete), start and end (events/sessions) and the affected titles
(bulk). `remember` shows its full text. A failed lookup falls back to a plain summary.

**Persistence.** Pending actions are rows in `ai_pending_actions` (arguments, summary, reasons,
targets, conversation id, expiry 15 minutes). They survive a restart, are single use
(`DELETE ... RETURNING`), are re-validated on confirm, and are capped (50 total, 10 per
conversation) with an explicit `pending_queue_full` error instead of silent eviction. Confirmed
actions run through the normal services with actor `asta`; ASTA never sets `allow_conflict`.

**Audit and errors.** `asta.tool.<status>` entries hold ids, enums, counts and declared field names
only; unknown tool names are recorded as `unknown`; service error text is replaced by fixed messages.
Metrics (`ai_metrics`) hold tokens and timings, never text.

## Consequences
- More confirmations after imports or after ASTA remembers something; deliberate.
- Conversations are never deleted automatically before 30 days; delete-all removes them.
- A user edit of an imported memory keeps its origin (still tainting) until the user deletes it.
