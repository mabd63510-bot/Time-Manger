import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
const tokensCss = readFileSync(new URL("./tokens.css", import.meta.url), "utf8");
const themeCss = readFileSync(new URL("./theme.css", import.meta.url), "utf8");
import { colorTokens, contrastRatio, statusMeta, type StatusKey } from "./index";

const c = colorTokens;
const statusKeys = Object.keys(statusMeta) as StatusKey[];

describe("status contrast", () => {
  for (const key of statusKeys) {
    it(`${key} fg on bg >= 4.5`, () => {
      const { fg, bg } = c.status[key];
      expect(contrastRatio(fg, bg)).toBeGreaterThanOrEqual(4.5);
    });
  }
});

describe("core contrast", () => {
  it("text-primary on canvas and surface >= 4.5", () => {
    expect(contrastRatio(c.textPrimary, c.canvas)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(c.textPrimary, c.surface)).toBeGreaterThanOrEqual(4.5);
  });
  it("accent on surface and on-accent on accent >= 4.5", () => {
    expect(contrastRatio(c.accent, c.surface)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(c.textOnAccent, c.accent)).toBeGreaterThanOrEqual(4.5);
  });
  it("border-strong >= 3 on surface and canvas", () => {
    expect(contrastRatio(c.borderStrong, c.surface)).toBeGreaterThanOrEqual(3);
    expect(contrastRatio(c.borderStrong, c.canvas)).toBeGreaterThanOrEqual(3);
  });
  it("text-secondary on surface >= 4.5", () => {
    expect(contrastRatio(c.textSecondary, c.surface)).toBeGreaterThanOrEqual(4.5);
  });
  it("contrastRatio is correct for black/white", () => {
    expect(contrastRatio("#000000", "#FFFFFF")).toBeCloseTo(21, 5);
  });
});

function flatten(o: unknown): string[] {
  if (typeof o === "string") return [o];
  return Object.values(o as Record<string, unknown>).flatMap(flatten);
}

describe("tokens.css matches colorTokens", () => {
  const css = tokensCss.toLowerCase();
  for (const hex of new Set(flatten(c))) {
    it(`contains ${hex}`, () => {
      expect(css).toContain(hex.toLowerCase());
    });
  }
  it("has no hex colors in theme.css", () => {
    expect(themeCss).not.toMatch(/#[0-9a-f]{3,8}\b/i);
  });
});

describe("statusMeta", () => {
  it("has icon, labelKey and css variables for every status", () => {
    for (const key of statusKeys) {
      const m = statusMeta[key];
      expect(m.icon).toBeTruthy();
      expect(m.labelKey).toBe(`status.${key}`);
      expect(tokensCss).toContain(`--tm-status-${m.cssKey}-fg`);
      expect(themeCss).toContain(`--color-status-${m.cssKey}-soft`);
    }
  });
});
