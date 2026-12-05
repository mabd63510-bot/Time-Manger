// Test backend for Playwright: starts the real API on an isolated port with a fresh data directory
// and exposes a tiny control server so a test can restart the API process (persistence check).
//   env: TM_DATA_DIR (wiped on start), TM_PORT (api, default 8765), E2E_CONTROL_PORT (default 8766)
import { spawn, spawnSync } from "node:child_process";
import { rmSync } from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "..");
const dataDir = process.env.TM_DATA_DIR;
if (!dataDir) throw new Error("TM_DATA_DIR is required");
const apiPort = process.env.TM_PORT ?? "8765";
const controlPort = Number(process.env.E2E_CONTROL_PORT ?? 8766);

// The API creates the directory itself with a user-only ACL (it refuses a pre-existing, wider one).
rmSync(dataDir, { recursive: true, force: true });

let child = null;

function start() {
  child = spawn("uv", ["run", "--directory", path.join(repo, "backend"), "python", "run.py"], {
    env: { ...process.env, TM_DATA_DIR: dataDir, TM_PORT: apiPort },
    stdio: "ignore",
  });
  child.on("exit", () => {
    child = null;
  });
}

function stop() {
  return new Promise((resolve) => {
    if (!child) return resolve();
    const c = child;
    c.once("exit", () => resolve());
    if (process.platform === "win32") spawnSync("taskkill", ["/pid", String(c.pid), "/T", "/F"], { stdio: "ignore" });
    else c.kill("SIGTERM");
  });
}

async function waitHealthy() {
  for (let i = 0; i < 200; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${apiPort}/api/v1/health`);
      if (res.ok) return;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error("backend did not become healthy");
}

start();

http
  .createServer((req, res) => {
    if (req.method === "POST" && req.url === "/restart") {
      stop()
        .then(() => {
          start();
          return waitHealthy();
        })
        .then(() => res.writeHead(200).end("restarted"))
        .catch((e) => res.writeHead(500).end(String(e)));
    } else if (req.method === "POST" && req.url === "/stop") {
      stop().then(() => res.writeHead(200).end("stopped"));
    } else {
      res.writeHead(404).end();
    }
  })
  .listen(controlPort, "127.0.0.1");

const shutdown = () => {
  void stop().then(() => process.exit(0));
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
process.on("exit", () => {
  if (child && process.platform === "win32") spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], { stdio: "ignore" });
});
