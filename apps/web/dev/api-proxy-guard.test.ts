import path from "node:path";
import { checkProxyRequest, resolveDataDir } from "./api-proxy-guard";

const base = { host: "127.0.0.1:5173" };

describe("checkProxyRequest", () => {
  it("allows same-origin requests (with and without Origin / Sec-Fetch-Site)", () => {
    expect(checkProxyRequest(base, 5173).ok).toBe(true);
    expect(checkProxyRequest({ host: "localhost:5173", origin: "http://localhost:5173", "sec-fetch-site": "same-origin" }, 5173).ok).toBe(true);
    expect(checkProxyRequest({ ...base, origin: "http://127.0.0.1:5173" }, "5173").ok).toBe(true);
  });

  it("rejects a foreign Host (DNS rebinding)", () => {
    expect(checkProxyRequest({ host: "evil.example:5173" }, 5173)).toEqual({ ok: false, reason: "host" });
    expect(checkProxyRequest({ host: "127.0.0.1:9999" }, 5173).ok).toBe(false);
    expect(checkProxyRequest({}, 5173).ok).toBe(false);
  });

  it("rejects a foreign Origin", () => {
    expect(checkProxyRequest({ ...base, origin: "https://evil.example" }, 5173)).toEqual({ ok: false, reason: "origin" });
    expect(checkProxyRequest({ ...base, origin: "null" }, 5173).ok).toBe(false);
  });

  it("rejects cross-site and same-site fetch metadata", () => {
    expect(checkProxyRequest({ ...base, "sec-fetch-site": "cross-site" }, 5173)).toEqual({ ok: false, reason: "fetch-site" });
    expect(checkProxyRequest({ ...base, "sec-fetch-site": "same-site" }, 5173).ok).toBe(false);
  });
});

describe("resolveDataDir", () => {
  it("prefers TM_DATA_DIR", () => {
    expect(resolveDataDir({ TM_DATA_DIR: "tmp-data", LOCALAPPDATA: "C:\\L" })).toBe(path.resolve("tmp-data"));
  });
  it("falls back to LOCALAPPDATA/TimeManger", () => {
    expect(resolveDataDir({ LOCALAPPDATA: "C:\\Local" })).toBe(path.join("C:\\Local", "TimeManger"));
  });
});
