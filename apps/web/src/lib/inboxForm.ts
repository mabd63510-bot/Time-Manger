import type { InboxEdit, InboxOut } from "@time-manger/contracts";
import { isoToLocalInput, localInputToIso } from "./tz";

export type InboxKind = InboxOut["classification"];

export interface InboxFormValues {
  classification: InboxKind;
  title: string;
  description: string;
  priority: string;
  estimatedMinutes: string;
  deadlineDate: string;
  deadlineAt: string;
  startAt: string;
  endAt: string;
  location: string;
  isFixed: boolean;
  body: string;
  folder: string;
  tags: string;
}

const str = (v: unknown): string => (typeof v === "string" ? v : "");

export function inboxToForm(item: InboxOut, tz: string): InboxFormValues {
  const p = item.proposed_payload;
  const dt = (v: unknown) => (typeof v === "string" && v ? isoToLocalInput(v, tz) : "");
  return {
    classification: item.classification,
    title: str(p["title"]) || item.title,
    description: str(p["description"]),
    priority: str(p["priority"]) || "medium",
    estimatedMinutes: typeof p["estimated_minutes"] === "number" ? String(p["estimated_minutes"]) : "",
    deadlineDate: str(p["deadline_date"]),
    deadlineAt: dt(p["deadline_at"]),
    startAt: dt(p["start_at"]),
    endAt: dt(p["end_at"]),
    location: str(p["location"]),
    isFixed: p["is_fixed"] !== false,
    body: str(p["body"]),
    folder: str(p["folder"]),
    tags: Array.isArray(p["tags"]) ? (p["tags"] as unknown[]).filter((x): x is string => typeof x === "string").join(", ") : "",
  };
}

export type BuiltEdit = { ok: true; edit: InboxEdit } | { ok: false; errors: string[] };

/**
 * PATCH body for the AI Inbox edit form. Only the fields of the chosen kind are sent. A field that was
 * set before and is now empty is sent as null (the API removes it). Returns i18n keys for local errors.
 */
export function buildInboxEdit(item: InboxOut, v: InboxFormValues, tz: string): BuiltEdit {
  const errors: string[] = [];
  const same = v.classification === item.classification;
  const before = same ? item.proposed_payload : {};
  const payload: Record<string, unknown> = {};
  const put = (key: string, value: unknown, empty: boolean) => {
    if (!empty) payload[key] = value;
    else if (before[key] !== undefined && before[key] !== null) payload[key] = null;
  };

  const title = v.title.trim();
  if (v.classification !== "unclassified" && !title) errors.push("tasks.form.errTitleRequired");
  if (title) payload["title"] = title;

  if (v.classification === "task") {
    put("description", v.description, v.description === "");
    if (v.priority) payload["priority"] = v.priority;
    const est = v.estimatedMinutes.trim();
    if (est && (!Number.isInteger(Number(est)) || Number(est) < 1 || Number(est) > 43_200)) errors.push("tasks.form.errEstimate");
    put("estimated_minutes", Number(est), est === "");
    put("deadline_date", v.deadlineDate, v.deadlineDate === "");
    const at = v.deadlineAt ? localInputToIso(v.deadlineAt, tz) : null;
    if (v.deadlineAt && !at) errors.push("tasks.form.errDeadline");
    put("deadline_at", at, !v.deadlineAt);
  } else if (v.classification === "event") {
    const start = localInputToIso(v.startAt, tz);
    const end = localInputToIso(v.endAt, tz);
    if (!start || !end) errors.push("calendar.form.errDates");
    else if (Date.parse(end) <= Date.parse(start)) errors.push("calendar.form.errOrder");
    else {
      payload["start_at"] = start;
      payload["end_at"] = end;
    }
    put("description", v.description, v.description === "");
    put("location", v.location.trim(), v.location.trim() === "");
    payload["is_fixed"] = v.isFixed;
  } else if (v.classification === "note") {
    put("body", v.body, v.body === "");
    put("folder", v.folder.trim(), v.folder.trim() === "");
    const tags = v.tags.split(",").map((x) => x.trim()).filter(Boolean);
    put("tags", tags, tags.length === 0);
  }

  if (errors.length > 0) return { ok: false, errors };
  const edit: InboxEdit = { payload };
  if (!same) edit.classification = v.classification;
  return { ok: true, edit };
}

/** Evidence text the item quotes from the source (first of quote/line), untrusted. */
export function evidenceQuote(evidence: Record<string, unknown>): string | null {
  for (const k of ["quote", "line"]) {
    const v = evidence[k];
    if (typeof v === "string" && v.trim()) return v;
  }
  return null;
}

/** Remaining evidence as short key/value pairs (rule, date, model...), all stringified. */
export function evidenceFacts(evidence: Record<string, unknown>): [string, string][] {
  return Object.entries(evidence)
    .filter(([k, v]) => k !== "quote" && k !== "line" && v !== null && v !== undefined && v !== "" && !(Array.isArray(v) && v.length === 0))
    .map(([k, v]) => [k, typeof v === "object" ? JSON.stringify(v) : String(v)]);
}
