import { api, BackendUnreachableError, type PreferencesOut, type PreferencesUpdate } from "@time-manger/contracts";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { isLocale, setLocale } from "../i18n";
import { backendLost } from "../lib/backendRecovery";
import { browserTimeZone } from "../lib/tz";
import { onDataChanged } from "./events";

interface PrefsValue {
  prefs: PreferencesOut | null;
  error: unknown;
  /** Time zone used for all calendar/task display: the preference, else the browser zone. */
  timeZone: string;
  reload: () => void;
  update: (patch: PreferencesUpdate) => Promise<PreferencesOut>;
}

const PrefsContext = createContext<PrefsValue>({
  prefs: null,
  error: null,
  timeZone: browserTimeZone(),
  reload: () => undefined,
  update: () => Promise.reject(new Error("PreferencesProvider missing")),
});

const STORAGE_KEY = "tm-locale";

function hasLocalLocaleChoice(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_KEY) !== null;
  } catch {
    return false;
  }
}

export function PreferencesProvider({ children }: { children: ReactNode }) {
  const [prefs, setPrefs] = useState<PreferencesOut | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let live = true;
    api.preferences
      .get()
      .then((p) => {
        if (!live) return;
        setPrefs(p);
        setError(null);
        // The saved language applies on first launch; a choice made in this browser wins afterwards.
        if (!hasLocalLocaleChoice() && isLocale(p.locale)) setLocale(p.locale, false);
      })
      .catch((e: unknown) => {
        if (live) setError(e);
        if (e instanceof BackendUnreachableError) backendLost();
      });
    return () => {
      live = false;
    };
  }, [tick]);

  const update = useCallback(async (patch: PreferencesUpdate) => {
    const next = await api.preferences.update(patch);
    setPrefs(next);
    return next;
  }, []);
  const reload = useCallback(() => setTick((n) => n + 1), []);
  // Refresh after the backend comes back (lib/backendRecovery) or data changed elsewhere.
  useEffect(() => onDataChanged(reload), [reload]);

  const value = useMemo<PrefsValue>(
    () => ({ prefs, error, timeZone: prefs?.timezone || browserTimeZone(), reload, update }),
    [prefs, error, reload, update],
  );
  return <PrefsContext value={value}>{children}</PrefsContext>;
}

// eslint-disable-next-line react-refresh/only-export-components -- hook lives next to its provider
export function usePrefs(): PrefsValue {
  return useContext(PrefsContext);
}
