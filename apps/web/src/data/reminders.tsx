import { api, type DueReminderOut } from "@time-manger/contracts";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { loadSeen, saveSeen } from "../lib/reminderSeen";

/** How often the app asks which reminders are due while it is open. */
export const REMINDER_POLL_MS = 30_000;

interface RemindersValue {
  due: DueReminderOut[];
  /** Reminders that fired since the user last closed the in-app notification. */
  fresh: DueReminderOut[];
  clearFresh: () => void;
  refresh: () => void;
  dismiss: (id: string) => Promise<void>;
  snooze: (id: string, minutes: number) => Promise<void>;
}

const none: RemindersValue = {
  due: [],
  fresh: [],
  clearFresh: () => undefined,
  refresh: () => undefined,
  dismiss: () => Promise.resolve(),
  snooze: () => Promise.resolve(),
};
const RemindersContext = createContext<RemindersValue>(none);

/** Polls GET /reminders/due while the app is open. The server decides what is due; the UI only shows it. */
export function RemindersProvider({ children, pollMs = REMINDER_POLL_MS }: { children: ReactNode; pollMs?: number }) {
  const [due, setDue] = useState<DueReminderOut[]>([]);
  const [fresh, setFresh] = useState<DueReminderOut[]>([]);
  // Remembered on this device, so a reminder already shown does not pop up again after a reload or app restart.
  const seen = useRef<Set<string>>(loadSeen());

  const refresh = useCallback(() => {
    api.reminders
      .due()
      .then((r) => {
        setDue(r.items);
        const unseen = r.items.filter((x) => !seen.current.has(`${x.id}:${x.due_at}`));
        for (const x of unseen) seen.current.add(`${x.id}:${x.due_at}`);
        if (unseen.length > 0) saveSeen(seen.current);
        if (unseen.length > 0) setFresh((cur) => [...cur, ...unseen]);
      })
      .catch(() => undefined); // offline or backend down: try again on the next tick
  }, []);

  useEffect(() => {
    refresh();
    const id = window.setInterval(refresh, pollMs);
    return () => window.clearInterval(id);
  }, [refresh, pollMs]);

  const dismiss = useCallback(
    async (id: string) => {
      await api.reminders.dismiss(id);
      setFresh((cur) => cur.filter((x) => x.id !== id));
      refresh();
    },
    [refresh],
  );
  const snooze = useCallback(
    async (id: string, minutes: number) => {
      await api.reminders.snooze(id, { minutes });
      setFresh((cur) => cur.filter((x) => x.id !== id));
      refresh();
    },
    [refresh],
  );
  const clearFresh = useCallback(() => setFresh([]), []);

  const value = useMemo(() => ({ due, fresh, clearFresh, refresh, dismiss, snooze }), [due, fresh, clearFresh, refresh, dismiss, snooze]);
  return <RemindersContext value={value}>{children}</RemindersContext>;
}

// eslint-disable-next-line react-refresh/only-export-components -- hook lives next to its provider
export function useDueReminders(): RemindersValue {
  return useContext(RemindersContext);
}
