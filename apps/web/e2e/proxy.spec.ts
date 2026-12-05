import { test, expect } from "@playwright/test";

// Security: the dev proxy only injects the token for same-origin requests; the client header
// comes from the web app itself, never from the proxy.
test("API request through the proxy without the client header is refused (403)", async ({ request }) => {
  const res = await request.get("/api/v1/tasks");
  expect(res.status()).toBe(403);
});

test("health works without the client header and never exposes the token", async ({ request }) => {
  const res = await request.get("/api/v1/health");
  expect(res.status()).toBe(200);
  expect(JSON.stringify(res.headers())).not.toMatch(/bearer/i);
});

test("a foreign Origin is rejected by the proxy before the token is attached", async ({ request }) => {
  const res = await request.get("/api/v1/tasks", { headers: { Origin: "https://evil.example", "X-Time-Manger-Client": "web" } });
  expect(res.status()).toBe(403);
  expect((await res.json()).error.code).toBe("proxy_forbidden");
});

test("cross-site fetch metadata is rejected", async ({ request }) => {
  const res = await request.get("/api/v1/tasks", { headers: { "Sec-Fetch-Site": "cross-site", "X-Time-Manger-Client": "web" } });
  expect(res.status()).toBe(403);
});

test("the web app sends the client header on every API request", async ({ page }) => {
  const seen: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("/api/v1/")) seen.push(r.headers()["x-time-manger-client"] ?? "missing");
  });
  await page.goto("/tasks");
  await expect(page.getByRole("heading", { level: 1, name: "Tasks" })).toBeVisible();
  await expect.poll(() => seen.length).toBeGreaterThan(0);
  expect(new Set(seen)).toEqual(new Set(["web"]));
});
