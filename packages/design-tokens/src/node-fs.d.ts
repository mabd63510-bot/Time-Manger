/* Minimal typing so tests can read files without installing @types/node. */
declare module "node:fs" {
  export function readFileSync(path: URL, encoding: "utf8"): string;
}
