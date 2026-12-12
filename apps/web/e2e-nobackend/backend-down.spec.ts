import { test, expect } from "@playwright/test";

// T-TR-10: with the backend stopped every screen still renders, and the data screens say so clearly.
// Notes, inbox and charts live on Home; documents, connections and memory are Settings sections.
const screens = [
  { path: "/", heading: "Home" },
  { path: "/calendar", heading: "Calendar" },
  { path: "/tasks", heading: "Tasks" },
  { path: "/settings", heading: "Settings" },
  { path: "/settings?section=documents", heading: "Settings" },
  { path: "/settings?section=connections", heading: "Settings" },
  { path: "/settings?section=ai", heading: "Settings" },
];

// Old addresses from before the redesign still work: they open where that screen lives now.
const moved = [
  { from: "/inbox", to: "/", heading: "Home" },
  { from: "/notes", to: "/", heading: "Home" },
  { from: "/analytics", to: "/", heading: "Home" },
  { from: "/documents", to: "/settings?section=documents", heading: "Settings" },
  { from: "/integrations", to: "/settings?section=connections", heading: "Settings" },
  { from: "/memory", to: "/settings?section=ai", heading: "Settings" },
];

for (const s of screens) {
  test(`${s.path} renders without the backend`, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(s.path);
    await expect(page.getByRole("heading", { level: 1, name: s.heading })).toBeVisible();
    await expect(page.getByRole("button", { name: "Open ASTA assistant" })).toBeVisible();
    expect(errors).toEqual([]);
  });
}

for (const m of moved) {
  test(`old address ${m.from} opens ${m.to} without the backend`, async ({ page }) => {
    await page.goto(m.from);
    await expect(page).toHaveURL((u) => u.pathname + u.search === m.to);
    await expect(page.getByRole("heading", { level: 1, name: m.heading })).toBeVisible();
  });
}

for (const s of screens.filter((x) => ["/tasks", "/calendar", "/", "/settings"].includes(x.path))) {
  test(`${s.path} shows the backend-not-running state with a retry`, async ({ page }) => {
    await page.goto(s.path);
    const alert = page.getByRole("alert").filter({ hasText: "Backend not running" }).first();
    await expect(alert).toBeVisible();
    await expect(alert).toContainText("pnpm api");
    await expect(alert.getByRole("button", { name: "Try again" })).toBeVisible();
  });
}

test("retry keeps showing the state while the backend is still down", async ({ page }) => {
  await page.goto("/tasks");
  const alert = page.getByRole("alert").filter({ hasText: "Backend not running" }).first();
  await alert.getByRole("button", { name: "Try again" }).click();
  await expect(alert).toBeVisible();
});

test("the backend-not-running message is translated", async ({ page }) => {
  await page.goto("/tasks");
  await page.getByRole("banner").getByRole("button", { name: "עברית" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "השרת אינו פועל" }).first()).toBeVisible();
});
