import type { AiMemory } from "@time-manger/contracts";
import { describe, expect, it } from "vitest";
import { filterMemories } from "./memory";

const m = (id: string, text: string, kind: string, origin: AiMemory["origin"], source: string | null = null): AiMemory => ({
  id, text, kind, origin, source, metadata: {}, created_at: "", updated_at: "", has_embedding: false,
});
const items = [m("1", "Prefers morning study", "preference", "user"), m("2", "Exam on Friday", "fact", "imported", "syllabus.pdf"), m("3", "מעדיף בוקר", "preference", "asta")];

describe("filterMemories", () => {
  it("searches text and source case-insensitively", () => {
    expect(filterMemories(items, "MORNING", "all", "all").map((x) => x.id)).toEqual(["1"]);
    expect(filterMemories(items, "syllabus", "all", "all").map((x) => x.id)).toEqual(["2"]);
    expect(filterMemories(items, "בוקר", "all", "all").map((x) => x.id)).toEqual(["3"]);
  });
  it("combines kind and origin", () => {
    expect(filterMemories(items, "", "preference", "all")).toHaveLength(2);
    expect(filterMemories(items, "", "preference", "asta").map((x) => x.id)).toEqual(["3"]);
    expect(filterMemories(items, "", "all", "imported").map((x) => x.id)).toEqual(["2"]);
  });
});
