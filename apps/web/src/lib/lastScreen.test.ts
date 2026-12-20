import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DRAFT_KEY, LAST_SCREEN_KEY, MAX_AGE_MS, draftToRestore, rememberScreen, saveDraft, screenToRestore, snapshotDraft } from "./lastScreen";

const g = globalThis as { Capacitor?: unknown; __tmRestored?: boolean };

describe("lastScreen", () => {
  beforeEach(() => {
    window.localStorage.clear();
    g.Capacitor = { isNativePlatform: () => true };
  });
  afterEach(() => {
    delete g.Capacitor;
    delete g.__tmRestored;
    document.body.innerHTML = "";
  });

  it("reopens the remembered screen only after Android restored the app", () => {
    rememberScreen("/tasks?x=1", 1000);
    expect(screenToRestore(2000)).toBeNull(); // a normal start opens Home
    g.__tmRestored = true;
    expect(screenToRestore(2000)).toBe("/tasks?x=1");
    expect(screenToRestore(1000 + MAX_AGE_MS + 1)).toBeNull(); // too old
  });

  it("ignores odd paths and does nothing outside the Android app", () => {
    g.__tmRestored = true;
    window.localStorage.setItem(LAST_SCREEN_KEY, JSON.stringify({ path: "//evil.example", at: 1 }));
    expect(screenToRestore(2)).toBeNull();
    window.localStorage.setItem(LAST_SCREEN_KEY, JSON.stringify({ path: "/onboarding", at: 1 }));
    expect(screenToRestore(2)).toBeNull();
    delete g.Capacitor;
    rememberScreen("/calendar", 5);
    expect(JSON.parse(window.localStorage.getItem(LAST_SCREEN_KEY)!).path).toBe("/onboarding");
  });

  it("keeps the typed text of an open dialog", () => {
    document.body.innerHTML = `<dialog open><h2>New task</h2><label for="t">Title</label><input id="t" value="Buy milk"><textarea aria-label="Notes"> </textarea></dialog>`;
    const d = snapshotDraft(document, 10);
    expect(d).toEqual({ title: "New task", fields: [{ label: "Title", value: "Buy milk" }], at: 10 });
    saveDraft(d);
    expect(draftToRestore(20)).toBeNull(); // only after a restore
    g.__tmRestored = true;
    expect(draftToRestore(20)?.fields[0]?.value).toBe("Buy milk");
    saveDraft(null);
    expect(window.localStorage.getItem(DRAFT_KEY)).toBeNull();
  });

  it("no dialog or nothing typed: nothing kept", () => {
    expect(snapshotDraft(document)).toBeNull();
    document.body.innerHTML = `<dialog open><h2>New task</h2><input value=""></dialog>`;
    expect(snapshotDraft(document)).toBeNull();
  });
});
