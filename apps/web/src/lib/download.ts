/** The Android app's native "save to Downloads" plugin (apps/mobile FileSavePlugin), when running inside it. */
interface FileSave {
  saveToDownloads(o: { filename: string; mimeType: string; base64: string }): Promise<{ name: string }>;
}

function nativeFileSave(): FileSave | null {
  const cap = (globalThis as { Capacitor?: { isNativePlatform?: () => boolean; Plugins?: { FileSave?: FileSave } } }).Capacitor;
  return cap?.isNativePlatform?.() && cap.Plugins?.FileSave ? cap.Plugins.FileSave : null;
}

/** Base64 of a Blob, without a data: prefix. */
export async function blobToBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

/**
 * Offer an in-memory Blob as a file download (no server round trip, nothing is stored).
 * In the Android app the WebView ignores blob downloads, so the file goes to Downloads through
 * the native plugin instead.
 */
export async function downloadBlob(blob: Blob, filename: string): Promise<void> {
  const native = nativeFileSave();
  if (native) {
    await native.saveToDownloads({ filename, mimeType: blob.type || "application/octet-stream", base64: await blobToBase64(blob) });
    return;
  }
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
