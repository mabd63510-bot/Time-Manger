import { ApiError } from "@time-manger/contracts";

export interface ConflictInfo {
  kind: string;
  id: string;
  title: string;
  start_at: string;
  end_at: string;
  is_fixed: boolean;
}

/** Conflicts from a 409 schedule_conflict error, or null for any other error. */
export function conflictsOf(e: unknown): ConflictInfo[] | null {
  if (e instanceof ApiError && e.code === "schedule_conflict") {
    return ((e.details as { conflicts?: ConflictInfo[] } | null)?.conflicts ?? []) as ConflictInfo[];
  }
  return null;
}
