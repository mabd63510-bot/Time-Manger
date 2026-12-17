// Serves the built web app (apps/web/dist) to the Android app's laptop build, with the same /api proxy rules as the
// Vite dev server (apps/web/vite.config.ts): same-origin guard first, the session token is read from the data
// directory and added here (the phone never holds it), Origin is forwarded untouched.
//
// Why: the dev server sends ~190 unbundled files (~14.6 MB) on every page load; the production build is a few files
// and much less data, so the phone starts and reloads faster (docs/phone/pre-install-qa.md).
//
// Usage (instead of `pnpm dev`, same port 5173 so the backend's allowed origins and the APK stay unchanged):
//   pnpm --filter @time-manger/web build
//   node apps/mobile/scripts/laptop-server.mjs          # TM_DATA_DIR / TM_PORT as for `pnpm api`
//   adb reverse tcp:5173 tcp:5173
import { createReadStream, existsSync, readFileSync, statSync } from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import zlib from "node:zlib";
import { checkProxyRequest, resolveDataDir } from "../../web/dev/api-proxy-guard.ts";

const port = Number(process.env.TM_WEB_PORT ?? 5173);
const apiPort = Number(process.env.TM_PORT ?? 8000);
const dist = fileURLToPath(new URL("../../web/dist/", import.meta.url));
const dataDir = resolveDataDir(process.env);
if (!existsSync(path.join(dist, "index.html"))) {
  console.error("apps/web/dist is missing. Run: pnpm --filter @time-manger/web build");
  process.exit(1);
}

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".webmanifest": "application/manifest+json",
  ".txt": "text/plain; charset=utf-8",
};
const COMPRESS = new Set([".html", ".js", ".css", ".json", ".svg", ".txt", ".webmanifest"]);

function readToken() {
  try {
    return readFileSync(path.join(dataDir, "session-token"), "utf8").trim() || null;
  } catch {
    return null;
  }
}

function jsonError(res, status, code, message) {
  if (res.headersSent) return res.end();
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify({ error: { code, message, details: null } }));
}

function proxyApi(req, res) {
  const verdict = checkProxyRequest(req.headers, port);
  if (!verdict.ok) return jsonError(res, 403, "proxy_forbidden", `Request rejected by the phone proxy (${verdict.reason}).`);
  const headers = { ...req.headers, host: `127.0.0.1:${apiPort}` };
  delete headers.authorization;
  const token = readToken();
  if (token) headers.authorization = `Bearer ${token}`;
  headers["x-forwarded-host"] = req.headers.host;
  headers["x-forwarded-for"] = req.socket.remoteAddress ?? "127.0.0.1";
  headers["x-forwarded-proto"] = "http";
  headers["x-forwarded-port"] = String(port);
  const up = http.request({ host: "127.0.0.1", port: apiPort, method: req.method, path: req.url, headers }, (r) => {
    res.writeHead(r.statusCode ?? 502, r.headers);
    r.pipe(res);
  });
  up.on("error", () => jsonError(res, 503, "backend_unreachable", "The Time Manger API is not running."));
  req.pipe(up);
}

function serveFile(req, res) {
  const url = new URL(req.url ?? "/", "http://x");
  let rel = decodeURIComponent(url.pathname);
  let file = path.join(dist, rel);
  if (!file.startsWith(dist)) return jsonError(res, 400, "bad_path", "Bad path.");
  // Single-page app: unknown paths get index.html (React Router handles them).
  if (!existsSync(file) || statSync(file).isDirectory()) {
    file = path.join(dist, "index.html");
    rel = "/index.html";
  }
  const ext = path.extname(file);
  const headers = {
    "Content-Type": TYPES[ext] ?? "application/octet-stream",
    // Hashed bundles never change; index.html must always be fresh so a rebuild is picked up.
    "Cache-Control": rel.startsWith("/assets/") ? "public, max-age=31536000, immutable" : "no-cache",
    "X-Content-Type-Options": "nosniff",
  };
  const gzip = COMPRESS.has(ext) && /\bgzip\b/.test(req.headers["accept-encoding"] ?? "");
  if (gzip) headers["Content-Encoding"] = "gzip";
  res.writeHead(200, headers);
  if (req.method === "HEAD") return res.end();
  const stream = createReadStream(file);
  (gzip ? stream.pipe(zlib.createGzip({ level: 6 })) : stream).pipe(res);
}

http
  .createServer((req, res) => {
    if (req.url?.startsWith("/api/")) return proxyApi(req, res);
    if (req.method !== "GET" && req.method !== "HEAD") return jsonError(res, 405, "method_not_allowed", "Only GET.");
    serveFile(req, res);
  })
  .listen(port, "127.0.0.1", () => console.log(`Time Manger phone server: http://127.0.0.1:${port} (web/dist, /api -> 127.0.0.1:${apiPort})`));
