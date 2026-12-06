// Fails when a stylesheet outside the design-tokens package hardcodes a color (R-065, G-05).
// Scans apps/**/*.css and packages/ui/**/*.css; dependency-free.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const SKIP = new Set(["node_modules", "dist", "build", "assets", "coverage", "test-results", "playwright-report", ".vite"]);
const COLOR = /#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?)\(/g;

function* cssFiles(dir) {
  for (const name of readdirSync(dir)) {
    if (SKIP.has(name)) continue;
    const full = join(dir, name);
    if (statSync(full).isDirectory()) yield* cssFiles(full);
    else if (name.endsWith(".css")) yield full;
  }
}

export function findColors(text) {
  const hits = [];
  text.split("\n").forEach((line, i) => {
    const code = line.replace(/\/\*.*?\*\//g, ""); // ignore single-line comments
    for (const m of code.matchAll(COLOR)) hits.push({ line: i + 1, text: m[0] });
  });
  return hits;
}

let failed = 0;
for (const base of ["apps", "packages/ui"]) {
  const dir = join(root, base);
  try {
    statSync(dir);
  } catch {
    continue;
  }
  for (const file of cssFiles(dir)) {
    for (const h of findColors(readFileSync(file, "utf8"))) {
      console.error(`${relative(root, file)}:${h.line}: hardcoded color "${h.text}" (use design tokens)`);
      failed++;
    }
  }
}
if (failed > 0) {
  console.error(`check-css-colors: ${failed} hardcoded color(s) found`);
  process.exit(1);
}
console.log("check-css-colors: no hardcoded colors in apps/**/*.css or packages/ui/**/*.css");
