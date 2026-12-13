import { api } from "@time-manger/contracts";
import { isOpen } from "../lib/eventLink";

/** How many open tasks are linked to an event (any occurrence). Errors count as none: the action still works. */
export async function openLinkedCount(eventId: string): Promise<number> {
  try {
    const list = await api.tasks.list({ event_id: eventId });
    return list.items.filter((x) => isOpen(x.status)).length;
  } catch {
    return 0;
  }
}
