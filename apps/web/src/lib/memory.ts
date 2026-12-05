import type { AiMemory } from "@time-manger/contracts";

/** Case-insensitive filter over text and source, plus kind and origin selectors ("all" = no filter). */
export function filterMemories(items: AiMemory[], q: string, kind: string, origin: string): AiMemory[] {
  const needle = q.trim().toLowerCase();
  return items.filter(
    (m) =>
      (kind === "all" || m.kind === kind) &&
      (origin === "all" || m.origin === origin) &&
      (!needle || m.text.toLowerCase().includes(needle) || (m.source ?? "").toLowerCase().includes(needle)),
  );
}
