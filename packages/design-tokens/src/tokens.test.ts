import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
const tokensCss = readFileSync(new URL("./tokens.css", import.meta.url), "utf8");
const themeCss = readFileSync(new URL("./theme.css", import.meta.url), "utf8");
import {
  aiStateMeta,
  categoryKeys,
  colorTokens,
  contrastRatio,
  importStateMeta,
  inboxKindMeta,
  inboxStateMeta,
  markerMeta,
  reminderStateMeta,
  statusMeta,
  type StatusKey,
} from "./index";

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

/* ---- Phase 2 semantic tokens: tested straight from tokens.css (var() aliases resolved) ---- */
const rawVars = new Map<string, string>();
for (const m of tokensCss.matchAll(/(--tm-[a-z0-9-]+):\s*([^;]+?);/g)) {
  rawVars.set(m[1]!, m[2]!.replace(/\/\*.*?\*\//g, "").trim());
}
function resolve(name: string): string {
  const v = rawVars.get(name);
  if (v === undefined) throw new Error(`Missing token ${name}`);
  const ref = /^var\((--tm-[a-z0-9-]+)\)$/.exec(v);
  return ref ? resolve(ref[1]!) : v;
}
const pairBases = [...rawVars.keys()]
  .filter((k) => k.endsWith("-fg"))
  .map((k) => k.slice(0, -3))
  .filter((b) => rawVars.has(`${b}-bg`));

describe("semantic pairs (-fg on -bg) >= 4.5:1", () => {
  for (const base of pairBases) {
    it(`${base}`, () => {
      expect(contrastRatio(resolve(`${base}-fg`), resolve(`${base}-bg`))).toBeGreaterThanOrEqual(4.5);
    });
  }
  it("covers every Phase 2 group", () => {
    for (const prefix of ["category-", "inbox-", "kind-", "reminder-", "untrusted", "asta-", "recording", "ai-", "import-"]) {
      expect(pairBases.some((b) => b.startsWith(`--tm-${prefix}`))).toBe(true);
    }
    expect(pairBases.filter((b) => b.startsWith("--tm-category-"))).toHaveLength(8);
  });
});

describe("semantic non-text marks >= 3:1 on surface", () => {
  const marks = [...rawVars.keys()].filter(
    (k) => /-border$|^--tm-chart-|-dot$/.test(k) && k !== "--tm-color-border-subtle" && k !== "--tm-color-border-strong",
  );
  it("finds the marks", () => expect(marks.length).toBeGreaterThanOrEqual(10));
  for (const name of marks) {
    it(`${name}`, () => {
      expect(contrastRatio(resolve(name), c.surface)).toBeGreaterThanOrEqual(3);
    });
  }
  it("card borders also hold 3:1 on their own card background", () => {
    expect(contrastRatio(resolve("--tm-untrusted-border"), resolve("--tm-untrusted-bg"))).toBeGreaterThanOrEqual(3);
    expect(contrastRatio(resolve("--tm-asta-confirm-border"), resolve("--tm-asta-confirm-bg"))).toBeGreaterThanOrEqual(3);
  });
});

describe("categories are never mistaken for statuses", () => {
  const statusColors = new Set(Object.values(c.status).flatMap((p) => [p.fg.toLowerCase(), p.bg.toLowerCase()]));
  it("has 8 distinct fg and bg colors that differ from every status color", () => {
    const fgs = categoryKeys.map((n) => resolve(`--tm-category-${n}-fg`).toLowerCase());
    const bgs = categoryKeys.map((n) => resolve(`--tm-category-${n}-bg`).toLowerCase());
    expect(new Set(fgs).size).toBe(8);
    expect(new Set(bgs).size).toBe(8);
    for (const v of [...fgs, ...bgs]) expect(statusColors.has(v)).toBe(false);
  });
  it("category text stays AA on white and beige too", () => {
    for (const n of categoryKeys) {
      const fg = resolve(`--tm-category-${n}-fg`);
      expect(contrastRatio(fg, c.surface)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(fg, c.canvas)).toBeGreaterThanOrEqual(4.5);
    }
  });
});

describe("chart series", () => {
  it("planned vs actual and met/late/missed are distinct colors", () => {
    expect(resolve("--tm-chart-planned")).not.toBe(resolve("--tm-chart-actual"));
    expect(new Set(["met", "late", "missed"].map((n) => resolve(`--tm-chart-${n}`))).size).toBe(3);
  });
  it("reuses status semantics where the meaning matches", () => {
    expect(resolve("--tm-chart-actual")).toBe(c.status.completed.fg.toLowerCase());
    expect(resolve("--tm-chart-met")).toBe(c.status.completed.fg.toLowerCase());
    expect(resolve("--tm-chart-missed")).toBe(c.status.missed.fg.toLowerCase());
  });
});

describe("D-2: owner secondary text value is kept, with a usage rule", () => {
  it("is #697586: AA on white, large-text only on beige", () => {
    expect(c.textSecondary).toBe("#697586");
    expect(resolve("--tm-color-text-secondary")).toBe("#697586");
    expect(contrastRatio(c.textSecondary, c.surface)).toBeGreaterThanOrEqual(4.5);
    const onCanvas = contrastRatio(c.textSecondary, c.canvas);
    expect(onCanvas).toBeLessThan(4.5);
    expect(onCanvas).toBeGreaterThanOrEqual(3);
  });
});

describe("Phase 2 state meta", () => {
  const groups = [
    ["inbox", inboxStateMeta],
    ["kind", inboxKindMeta],
    ["reminder", reminderStateMeta],
    ["import", importStateMeta],
    ["ai", aiStateMeta],
  ] as const;
  for (const [group, meta] of groups) {
    it(`${group}: icon, label key, css variables and Tailwind utilities exist`, () => {
      for (const m of Object.values(meta)) {
        expect(m.icon).toBeTruthy();
        expect(m.labelKey).toMatch(/^[a-z]+\.[a-z]+(\.[a-z_]+)?$/);
        expect(rawVars.has(`--tm-${group}-${m.cssKey}-fg`)).toBe(true);
        expect(rawVars.has(`--tm-${group}-${m.cssKey}-bg`)).toBe(true);
        expect(themeCss).toContain(`--color-${group}-${m.cssKey}-soft`);
      }
    });
  }
  it("markers (untrusted, recording) have icon + label and tokens", () => {
    for (const m of Object.values(markerMeta)) {
      expect(m.icon).toBeTruthy();
      expect(rawVars.has(`--tm-${m.cssKey}-fg`)).toBe(true);
      expect(themeCss).toContain(`--color-${m.cssKey}-soft`);
    }
  });
  it("theme.css maps categories, chart series and borders", () => {
    for (const n of categoryKeys) expect(themeCss).toContain(`--color-category-${n}-soft`);
    for (const n of ["planned", "actual", "met", "late", "missed", "open"]) {
      expect(themeCss).toContain(`--color-chart-${n}`);
    }
    expect(themeCss).toContain("--color-untrusted-border");
    expect(themeCss).toContain("--color-asta-confirm-soft");
  });
});
