import { act } from "@testing-library/react";
import { i18n, setLocale } from ".";

describe("locale switching", () => {
  afterEach(async () => {
    await act(async () => {
      setLocale("en");
    });
  });

  it.each([
    ["he", "rtl"],
    ["ar", "rtl"],
    ["en", "ltr"],
  ] as const)("sets lang and dir for %s", async (lng, dir) => {
    await act(async () => {
      setLocale(lng);
    });
    expect(document.documentElement.lang).toBe(lng);
    expect(document.documentElement.dir).toBe(dir);
  });

  it("translates navigation and the dashboard, with English as the fallback language", async () => {
    await act(async () => {
      setLocale("he");
    });
    expect(i18n.t("nav.calendar")).toBe("יומן");
    expect(i18n.t("dashboard.agenda")).toBe("סדר היום של היום");
    expect(i18n.options.fallbackLng).toEqual(["en"]);
  });
});
