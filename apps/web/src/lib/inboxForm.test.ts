import type { InboxOut } from "@time-manger/contracts";
import { describe, expect, it } from "vitest";
import { buildInboxEdit, evidenceFacts, evidenceQuote, inboxToForm } from "./inboxForm";

const item = (over: Partial<InboxOut> = {}): InboxOut => ({
  id: "1", classification: "task", confidence: null, created_at: "", document_id: null,
  evidence: {}, proposed_payload: { title: "Submit essay", deadline_date: "2026-06-30" }, provenance: null,
  resolved_at: null, resolved_entity: null, resolved_id: null, source_item_id: null,
  status: "pending_review", title: "Submit essay", updated_at: "", ...over,
});

describe("inbox form", () => {
  it("loads a task proposal into the form", () => {
    const f = inboxToForm(item(), "UTC");
    expect(f).toMatchObject({ classification: "task", title: "Submit essay", deadlineDate: "2026-06-30", priority: "medium" });
  });

  it("sends only changed-kind fields and nulls a removed field", () => {
    const f = { ...inboxToForm(item(), "UTC"), deadlineDate: "", description: "read first" };
    const out = buildInboxEdit(item(), f, "UTC");
    expect(out).toEqual({ ok: true, edit: { payload: { title: "Submit essay", description: "read first", priority: "medium", deadline_date: null } } });
  });

  it("includes the classification only when the kind changes and starts from that kind's fields", () => {
    const f = { ...inboxToForm(item(), "UTC"), classification: "note" as const, body: "text" };
    const out = buildInboxEdit(item(), f, "UTC");
    expect(out.ok && out.edit.classification).toBe("note");
    expect(out.ok && out.edit.payload).toEqual({ title: "Submit essay", body: "text" });
  });

  it("converts event times from the preference zone to UTC and validates the order", () => {
    const f = { ...inboxToForm(item(), "Asia/Jerusalem"), classification: "event" as const, startAt: "2026-07-01T10:00", endAt: "2026-07-01T11:00" };
    const out = buildInboxEdit(item(), f, "Asia/Jerusalem");
    expect(out.ok && out.edit.payload).toMatchObject({ start_at: "2026-07-01T07:00:00.000Z", end_at: "2026-07-01T08:00:00.000Z", is_fixed: true });
    const bad = buildInboxEdit(item(), { ...f, endAt: "2026-07-01T09:00" }, "Asia/Jerusalem");
    expect(bad).toEqual({ ok: false, errors: ["calendar.form.errOrder"] });
  });

  it("requires a title for task, event and note", () => {
    const out = buildInboxEdit(item(), { ...inboxToForm(item(), "UTC"), title: " " }, "UTC");
    expect(out).toMatchObject({ ok: false });
  });

  it("splits evidence into the quoted source text and short facts", () => {
    const ev = { rule: "literal_date", line: "Essay due 2026-06-30", date_mentioned: "2026-06-30", empty: "", list: [] };
    expect(evidenceQuote(ev)).toBe("Essay due 2026-06-30");
    expect(evidenceFacts(ev)).toEqual([["rule", "literal_date"], ["date_mentioned", "2026-06-30"]]);
    expect(evidenceQuote({ quote: "q" })).toBe("q");
    expect(evidenceQuote({})).toBeNull();
  });
});
