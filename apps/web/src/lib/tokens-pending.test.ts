import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import * as m from "./tokens-pending";

const themeCss = readFileSync(path.resolve(import.meta.dirname, "../../../../packages/design-tokens/src/theme.css"), "utf8");
const defined = new Set([...themeCss.matchAll(/--color-([a-z0-9-]+):/g)].map((x) => x[1]!));

function tokenNames(classes: string): string[] {
  return classes
    .split(/\s+/)
    .map((c) => /^(?:bg|text|fill|border)-(.+)$/.exec(c)?.[1])
    .filter((n): n is string => !!n && n !== "subtle" && n !== "strong" && n !== "dashed");
}

describe("tokens-pending", () => {
  it("every class it hands out refers to a token that exists in theme.css", () => {
    const all: string[] = [
      ...m.CATEGORY_TOKENS.map((c) => m.categoryClass(c)),
      m.inboxStatusClass("pending_review"), m.inboxStatusClass("approved"), m.inboxStatusClass("rejected"),
      m.kindClass("task"), m.kindClass("event"), m.kindClass("note"), m.kindClass("unclassified"),
      m.reminderClass("active"), m.reminderClass("snoozed"), m.reminderClass("dismissed"),
      m.importClass("processing"), m.importClass("completed"), m.importClass("partial"), m.importClass("failed"),
      m.untrustedBox, m.astaConfirmBox, m.astaImportedWarning, m.recordingBadge, m.recordingDot, m.aiOffBox, m.aiUnavailableBox,
      ...Object.values(m.chart), ...Object.values(m.chartSwatch),
    ];
    const missing = all.flatMap(tokenNames).filter((n) => !defined.has(n));
    expect(missing, m.TOKENS_LANDED ? "set TOKENS_LANDED = false until the tokens exist" : "").toEqual([]);
  });

  it("falls back to a neutral chip for an unknown category token", () => {
    expect(m.categoryClass("rainbow")).toBe("bg-canvas text-ink");
    expect(m.categoryClass(null)).toBe("bg-canvas text-ink");
  });
});
