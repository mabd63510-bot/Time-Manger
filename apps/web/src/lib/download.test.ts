import { afterEach, describe, expect, it, vi } from "vitest";
import { blobToBase64, downloadBlob, exportFilename } from "./download";

afterEach(() => {
  delete (globalThis as { Capacitor?: unknown }).Capacitor;
  vi.restoreAllMocks();
});

describe("download", () => {
  it("encodes a blob as base64, also when it is larger than one chunk", async () => {
    expect(await blobToBase64(new Blob(["héllo"]))).toBe(btoa(String.fromCharCode(...new TextEncoder().encode("héllo"))));
    const big = new Uint8Array(70_000).map((_, i) => i % 251);
    const b64 = await blobToBase64(new Blob([big]));
    expect(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))).toEqual(big);
  });

  it("inside the Android app, saves through the native plugin instead of a blob link", async () => {
    const saveToDownloads = vi.fn().mockResolvedValue({ name: "x.json" });
    (globalThis as { Capacitor?: unknown }).Capacitor = { isNativePlatform: () => true, Plugins: { FileSave: { saveToDownloads } } };
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click");
    await downloadBlob(new Blob(['{"a":1}'], { type: "application/json" }), "x.json");
    expect(saveToDownloads).toHaveBeenCalledWith({ filename: "x.json", mimeType: "application/json", base64: btoa('{"a":1}') });
    expect(click).not.toHaveBeenCalled();
  });

  it("a native save error reaches the caller", async () => {
    (globalThis as { Capacitor?: unknown }).Capacitor = { isNativePlatform: () => true, Plugins: { FileSave: { saveToDownloads: () => Promise.reject(new Error("failed")) } } };
    await expect(downloadBlob(new Blob(["x"]), "x.txt")).rejects.toThrow("failed");
  });

  it("in a browser, clicks a download link", async () => {
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    URL.createObjectURL = vi.fn(() => "blob:x");
    URL.revokeObjectURL = vi.fn();
    await downloadBlob(new Blob(["x"]), "x.txt");
    expect(click).toHaveBeenCalledOnce();
  });

  it("names files by the local day", () => {
    expect(exportFilename("export", "zip", new Date(2026, 11, 2))).toBe("time-manger-export-2026-12-02.zip");
  });
});
