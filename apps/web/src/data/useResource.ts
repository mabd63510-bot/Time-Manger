import { ApiError, BackendUnreachableError } from "@time-manger/contracts";
import { useCallback, useEffect, useRef, useState } from "react";
import { backendLost } from "../lib/backendRecovery";
import { onDataChanged } from "./events";

export interface Resource<T> {
  data: T | null;
  error: unknown;
  loading: boolean;
  reload: () => void;
}

/**
 * Minimal fetch-state hook. `load` is re-run when `deps` change or `reload()` is called.
 * Stale responses are ignored. Previous data stays visible while a reload is in flight.
 */
export function useResource<T>(load: () => Promise<T>, deps: readonly unknown[]): Resource<T> {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<unknown>(null);

  const [tick, setTick] = useState(0);
  const seq = useRef(0);
  const loadRef = useRef(load);

  useEffect(() => {
    loadRef.current = load;
  });

  useEffect(() => {
    const id = ++seq.current;
    loadRef
      .current()
      .then((d) => {
        if (id !== seq.current) return;
        setData(d);
        setError(null);
      })
      .catch((e: unknown) => {
        if (id !== seq.current) return;
        setError(e);
        // Backend down: check again by itself and refresh every screen when it is back (lib/backendRecovery).
        if (e instanceof BackendUnreachableError) backendLost();
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- deps are supplied by the caller
  }, [...deps, tick]);

  const reload = useCallback(() => setTick((n) => n + 1), []);
  // Data changed elsewhere (for example ASTA applied a confirmed action): refresh quietly.
  useEffect(() => onDataChanged(reload), [reload]);
  return { data, error, loading: data === null && error === null, reload };
}

export function isBackendDown(e: unknown): boolean {
  return e instanceof BackendUnreachableError;
}

export function errorMessage(e: unknown): string {
  if (e instanceof ApiError) return e.message;
  if (e instanceof Error) return e.message;
  return String(e);
}

/** Field-level messages from a 422 validation_error ("loc: msg"). */
export function validationMessages(e: unknown): string[] {
  if (!(e instanceof ApiError)) return [];
  if (!Array.isArray(e.details) || e.details.length === 0) return [e.message];
  return (e.details as { loc?: unknown[]; msg?: string }[]).map((d) => {
    const field = (d.loc ?? []).filter((x) => x !== "body").join(".");
    return field ? `${field}: ${d.msg ?? ""}` : (d.msg ?? "");
  });
}
