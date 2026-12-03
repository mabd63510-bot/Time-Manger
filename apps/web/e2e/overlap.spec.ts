import { test, expect } from "@playwright/test";
import { openScreen, screens } from "./helpers";

for (const s of screens) {
  test(`ASTA button overlaps no interactive element at the bottom of ${s.slug}`, async ({ page }) => {
    await openScreen(page, s.path, s.heading);
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await page.waitForTimeout(150);

    const overlaps = await page.evaluate(() => {
      const asta = document.querySelector<HTMLElement>('button[aria-label="Open ASTA assistant"]');
      if (!asta) return ["ASTA button missing"];
      const a = asta.getBoundingClientRect();
      const out: string[] = [];
      const sel = 'a, button, input, select, textarea, [role="button"]';
      for (const el of document.querySelectorAll<HTMLElement>(sel)) {
        if (el === asta) continue;
        const cs = getComputedStyle(el);
        const r = el.getBoundingClientRect();
        if (cs.display === "none" || cs.visibility === "hidden" || r.width === 0 || r.height === 0) continue;
        if (el.closest("[hidden]")) continue;
        const hit = r.left < a.right && r.right > a.left && r.top < a.bottom && r.bottom > a.top;
        if (hit) out.push(`${el.tagName} ${el.getAttribute("aria-label") ?? el.textContent?.trim().slice(0, 30)}`);
      }
      return out;
    });
    expect(overlaps).toEqual([]);
  });
}
