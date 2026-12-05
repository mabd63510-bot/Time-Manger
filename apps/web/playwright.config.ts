import { defineConfig, devices } from "@playwright/test";
import path from "node:path";

// The e2e backend runs on its own port with a throw-away data directory, so tests never touch real data.
// The test web server uses port 5174 and is never reused, so a developer server on 5173 and an API on
// 8000 are left alone.
const dataDir = path.join(import.meta.dirname, "test-results", "e2e-data");
const apiPort = "8765";

export default defineConfig({
  testDir: "./e2e",
  outputDir: "./test-results/artifacts",
  // One worker: all tests share one backend and database.
  workers: 1,
  fullyParallel: false,
  retries: 0,
  reporter: [["list"]],
  use: { baseURL: "http://127.0.0.1:5174", trace: "off" },
  webServer: [
    {
      command: "node e2e/support/backend.mjs",
      url: `http://127.0.0.1:${apiPort}/api/v1/health`,
      reuseExistingServer: false,
      timeout: 120_000,
      env: {
        TM_DATA_DIR: dataDir,
        TM_PORT: apiPort,
        E2E_CONTROL_PORT: "8766",
        // The test web server runs on 5174 so it never collides with a developer server on 5173.
        TM_ALLOWED_ORIGINS: "http://127.0.0.1:5174",
        TM_ALLOWED_FORWARDED_HOSTS: "127.0.0.1:5174",
      },
    },
    {
      command: "pnpm exec vite --host 127.0.0.1 --port 5174 --strictPort",
      url: "http://127.0.0.1:5174",
      reuseExistingServer: false,
      timeout: 120_000,
      env: { TM_DATA_DIR: dataDir, TM_PORT: apiPort, TM_WEB_PORT: "5174" },
    },
  ],
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } },
    { name: "mobile", use: { ...devices["Desktop Chrome"], viewport: { width: 390, height: 844 } } },
  ],
});
