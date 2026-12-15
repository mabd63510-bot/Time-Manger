import { describe, expect, it } from "vitest";
import { splitQuickNote } from "./quickNote";

describe("quick note", () => {
  it("uses the first line as the title and the rest as the text", () => {
    expect(splitQuickNote("  Buy milk  ")).toEqual({ title: "Buy milk", body: "" });
    expect(splitQuickNote("Call Dana\nabout the trip\nand the budget")).toEqual({ title: "Call Dana", body: "about the trip\nand the budget" });
  });
  it("keeps a long single line whole in the text, with a short title", () => {
    const long = "x".repeat(200);
    const n = splitQuickNote(long);
    expect(n.title.length).toBeLessThanOrEqual(120);
    expect(n.body).toBe(long);
  });
});
