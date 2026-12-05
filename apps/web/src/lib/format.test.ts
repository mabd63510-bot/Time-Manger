import { describe, expect, it } from "vitest";
import { extensionOf, formatBytes } from "./format";

describe("format", () => {
  it("formats sizes", () => {
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(2048)).toBe("2 KB");
    expect(formatBytes(20 * 1024 * 1024)).toBe("20 MB");
  });
  it("finds the extension", () => {
    expect(extensionOf("Notes.TXT")).toBe(".txt");
    expect(extensionOf("archive.tar.gz")).toBe(".gz");
    expect(extensionOf(".hidden")).toBe("");
    expect(extensionOf("noext")).toBe("");
  });
});
