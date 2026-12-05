import os from "node:os";
import path from "node:path";

/** Dev-proxy request guard (security review): runs before the session token is attached. */

type HeaderValue = string | string[] | undefined;
export type HeaderBag = Record<string, HeaderValue>;

export type GuardResult = { ok: true } | { ok: false; reason: "host" | "origin" | "fetch-site" };

const first = (v: HeaderValue): string | undefined => (Array.isArray(v) ? v[0] : v);

/**
 * Allow a request only if it came from this dev server's own origin:
 *  - Host is exactly 127.0.0.1:<port> or localhost:<port>
 *  - Origin, if present, is http://127.0.0.1:<port> or http://localhost:<port>
 *  - Sec-Fetch-Site is same-origin or absent
 * Applies to every method, GET included.
 */
export function checkProxyRequest(headers: HeaderBag, port: number | string): GuardResult {
  const hosts = [`127.0.0.1:${port}`, `localhost:${port}`];
  const host = first(headers["host"]);
  if (!host || !hosts.includes(host)) return { ok: false, reason: "host" };
  const origin = first(headers["origin"]);
  if (origin !== undefined && !hosts.some((h) => origin === `http://${h}`)) return { ok: false, reason: "origin" };
  const site = first(headers["sec-fetch-site"]);
  if (site !== undefined && site !== "same-origin") return { ok: false, reason: "fetch-site" };
  return { ok: true };
}

/** Token directory: TM_DATA_DIR if set, else %LOCALAPPDATA%\TimeManger. */
export function resolveDataDir(env: Record<string, string | undefined>): string {
  if (env["TM_DATA_DIR"]) return path.resolve(env["TM_DATA_DIR"]);
  const local = env["LOCALAPPDATA"] ?? path.join(os.homedir(), "AppData", "Local");
  return path.join(local, "TimeManger");
}
