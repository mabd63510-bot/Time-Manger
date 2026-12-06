import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ar } from "./ar";
import { en } from "./en";
import { arExtra } from "./extra/ar";
import { enExtra } from "./extra/en";
import { heExtra } from "./extra/he";
import { arFill, heFill } from "./fill";
import { he } from "./he";
import { deepMerge, leafPaths } from "./merge";

const merged = deepMerge(en, enExtra);
const all = new Set(leafPaths(merged));

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const full = path.join(dir, n);
    if (statSync(full).isDirectory()) return n === "i18n" ? [] : sources(full);
    return /\.(ts|tsx)$/.test(n) && !/\.test\./.test(n) ? [full] : [];
  });
}

describe("translations", () => {
  it("Hebrew and Arabic cover every English extra string", () => {
    const want = leafPaths(enExtra);
    expect(want.filter((k) => !leafPaths(heExtra).includes(k)), "missing in Hebrew").toEqual([]);
    expect(want.filter((k) => !leafPaths(arExtra).includes(k)), "missing in Arabic").toEqual([]);
  });

  it("Hebrew and Arabic keep every {{placeholder}} of the English text", () => {
    const get = (tree: object, p: string): string => p.split(".").reduce<unknown>((o, k) => (o as Record<string, unknown>)[k], tree) as string;
    const ph = (s: string) => [...s.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).sort().join(",");
    const bad: string[] = [];
    for (const p of leafPaths(enExtra)) {
      for (const [name, tree] of [["he", heExtra], ["ar", arExtra]] as const) {
        if (ph(get(tree, p)) !== ph(get(enExtra, p))) bad.push(`${name}:${p}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it("every literal t('key') used in the app exists in English", () => {
    const missing: string[] = [];
    for (const file of sources(path.resolve(import.meta.dirname, ".."))) {
      const text = readFileSync(file, "utf8");
      for (const m of text.matchAll(/\bt\(\s*"([A-Za-z][\w.]*)"/g)) {
        const key = m[1]!;
        if (!all.has(key)) missing.push(`${path.basename(file)}: ${key}`);
      }
    }
    expect([...new Set(missing)]).toEqual([]);
  });

  it("the merged Hebrew and Arabic resources keep the base keys", () => {
    expect(leafPaths(deepMerge(he, heExtra)).length).toBeGreaterThan(leafPaths(he).length);
    expect(leafPaths(deepMerge(ar, arExtra)).length).toBeGreaterThan(leafPaths(ar).length);
  });
});

describe("full translation coverage", () => {
  it("Hebrew and Arabic have every English string, with the same {{placeholders}}", () => {
    const en_ = deepMerge(en, enExtra);
    const get = (tree: object, p: string): string | undefined => p.split(".").reduce<unknown>((o, k) => (o as Record<string, unknown> | undefined)?.[k], tree) as string | undefined;
    const ph = (s: string) => [...s.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).sort().join(",");
    const missing: string[] = [];
    for (const [name, tree] of [
      ["he", deepMerge(deepMerge(he, heFill), heExtra)],
      ["ar", deepMerge(deepMerge(ar, arFill), arExtra)],
    ] as const) {
      for (const p of leafPaths(en_)) {
        const v = get(tree, p);
        if (v === undefined || ph(v) !== ph(get(en_, p)!)) missing.push(`${name}:${p}`);
      }
    }
    expect(missing).toEqual([]);
  });
});
