import { defineConfig, devices } from "@playwright/test";
import path from "node:path";

// T-TR-10: only the web dev server runs. The proxy points at a port where nothing listens,
// so every API call fails like it does when the backend is stopped.
export default defineConfig({
  testDir: "./e2e-nobackend",
  outputDir: "./test-results/artifacts-nobackend",
  workers: 1,
  retries: 0,
  reporter: [["list"]],
  // Existing tests run as a returning user: first-run onboarding (Phase 14) is marked finished. The onboarding
  // spec starts from an empty storage state instead.
  use: {
    baseURL: "http://127.0.0.1:5174",
    trace: "off",
    storageState: {
      cookies: [],
      origins: [{ origin: "http://127.0.0.1:5174", localStorage: [{ name: "tm-onboarding", value: JSON.stringify({ status: "completed", step: 5, ai: "none" }) }] }],
    },
  },
  webServer: {
    command: "pnpm exec vite --host 127.0.0.1 --port 5174 --strictPort",
    url: "http://127.0.0.1:5174",
    reuseExistingServer: false,
    timeout: 120_000,
    env: { TM_WEB_PORT: "5174", TM_PORT: "8799", TM_DATA_DIR: path.join(import.meta.dirname, "test-results", "nobackend-data") },
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } },
    { name: "mobile", use: { ...devices["Desktop Chrome"], viewport: { width: 390, height: 844 } } },
  ],
});
