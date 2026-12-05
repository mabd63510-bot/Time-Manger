import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { readFileSync } from "node:fs";
import type { ServerResponse } from "node:http";
import path from "node:path";
import { defineConfig, type Plugin } from "vite";
import { checkProxyRequest, resolveDataDir } from "./dev/api-proxy-guard";

// Dev proxy for the local API. Security rules (security review, supersede backend/API.md):
//  - the guard below runs first and rejects (403) anything that is not same-origin, for all methods;
//  - Origin is forwarded untouched and the proxy never sets X-Time-Manger-Client (only app code does);
//  - this Node process reads the session token from the data directory on every request, so the
//    browser never holds it and backend restarts are picked up.
const webPort = Number(process.env.TM_WEB_PORT ?? 5173);
const dataDir = resolveDataDir(process.env);
const apiTarget = `http://127.0.0.1:${process.env.TM_PORT ?? "8000"}`;

function readToken(): string | null {
  try {
    return readFileSync(path.join(dataDir, "session-token"), "utf8").trim() || null;
  } catch {
    return null;
  }
}

function jsonError(res: ServerResponse, status: number, code: string, message: string): void {
  if (res.headersSent) return;
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify({ error: { code, message, details: null } }));
}

function apiGuard(): Plugin {
  return {
    name: "tm-api-guard",
    configureServer(server) {
      // Registered before Vite's own middlewares (including the proxy).
      server.middlewares.use("/api", (req, res, next) => {
        const verdict = checkProxyRequest(req.headers, webPort);
        if (!verdict.ok) {
          jsonError(res, 403, "proxy_forbidden", `Request rejected by the dev proxy (${verdict.reason}).`);
          return;
        }
        next();
      });
    },
  };
}

export default defineConfig({
  plugins: [apiGuard(), react(), tailwindcss()],
  server: {
    host: "127.0.0.1",
    port: 5173,
    strictPort: true,
    proxy: {
      "/api": {
        target: apiTarget,
        changeOrigin: true, // upstream Host becomes 127.0.0.1:<api port>; Origin is left as the browser sent it
        xfwd: true, // X-Forwarded-Host reaches the backend
        configure: (proxy) => {
          proxy.on("proxyReq", (proxyReq) => {
            const token = readToken();
            proxyReq.removeHeader("authorization");
            if (token) proxyReq.setHeader("Authorization", `Bearer ${token}`);
          });
          proxy.on("error", (_err, _req, res) => {
            const r = res as ServerResponse;
            if (typeof r.writeHead === "function") jsonError(r, 503, "backend_unreachable", "The Time Manger API is not running.");
          });
        },
      },
    },
  },
  preview: { host: "127.0.0.1", port: 4173, strictPort: true },
});
