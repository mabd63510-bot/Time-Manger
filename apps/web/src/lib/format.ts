/** Human-readable byte size (1 KB = 1024 B), locale-neutral digits handled by the caller's Intl. */
export function formatBytes(bytes: number, locale = "en"): string {
  const nf = (n: number) => new Intl.NumberFormat(locale, { maximumFractionDigits: n >= 100 ? 0 : 1 }).format(n);
  if (bytes < 1024) return `${nf(bytes)} B`;
  if (bytes < 1024 * 1024) return `${nf(bytes / 1024)} KB`;
  if (bytes < 1024 ** 3) return `${nf(bytes / 1024 ** 2)} MB`;
  return `${nf(bytes / 1024 ** 3)} GB`;
}

/** Extension (with dot, lower case) of a file name, or "". */
export function extensionOf(name: string): string {
  const i = name.lastIndexOf(".");
  return i > 0 ? name.slice(i).toLowerCase() : "";
}
