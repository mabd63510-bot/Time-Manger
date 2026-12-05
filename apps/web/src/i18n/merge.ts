/** Same shape as T but every leaf is optional (missing translations fall back to English). */
export type DeepPartialStrings<T> = { [K in keyof T]?: T[K] extends string ? string : DeepPartialStrings<T[K]> };

type Tree = { [k: string]: string | Tree };

/** Deep merge: `over` wins; objects merge, strings replace. Neither input is mutated. */
export function deepMerge<A extends object, B extends object>(base: A, over: B): A & B {
  const out: Tree = { ...(base as Tree) };
  for (const [k, v] of Object.entries(over as Tree)) {
    const cur = out[k];
    out[k] = typeof v === "object" && v !== null && typeof cur === "object" && cur !== null ? deepMerge(cur, v) : v;
  }
  return out as A & B;
}

/** Dotted paths of every string leaf. */
export function leafPaths(tree: object, prefix = ""): string[] {
  return Object.entries(tree as Tree).flatMap(([k, v]) => (typeof v === "string" ? [`${prefix}${k}`] : leafPaths(v, `${prefix}${k}.`)));
}
