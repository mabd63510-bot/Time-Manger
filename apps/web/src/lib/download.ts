/** Offer an in-memory Blob as a file download (no server round trip, nothing is stored). */
export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** `time-manger-<what>-2026-06-30.<ext>` from a Date, local calendar day. */
export function exportFilename(what: string, ext: string, now = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `time-manger-${what}-${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}.${ext}`;
}
