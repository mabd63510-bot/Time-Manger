import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import { ar } from "./ar";
import { en } from "./en";
import { he } from "./he";
import { arExtra } from "./extra/ar";
import { enExtra } from "./extra/en";
import { heExtra } from "./extra/he";
import { arFill, heFill } from "./fill";
import { deepMerge } from "./merge";

export const locales = ["en", "he", "ar"] as const;
export type Locale = (typeof locales)[number];
export const rtlLocales: readonly Locale[] = ["he", "ar"];
const STORAGE_KEY = "tm-locale";

export function isLocale(v: string | null | undefined): v is Locale {
  return !!v && (locales as readonly string[]).includes(v);
}

export function localeDir(l: Locale): "ltr" | "rtl" {
  return rtlLocales.includes(l) ? "rtl" : "ltr";
}

/** Keeps <html lang dir> in sync with the active locale. */
export function applyDocumentLocale(l: string): void {
  const locale: Locale = isLocale(l) ? l : "en";
  document.documentElement.lang = locale;
  document.documentElement.dir = localeDir(locale);
}

function initialLocale(): Locale {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (isLocale(stored)) return stored;
  } catch {
    /* storage unavailable: fall back to English */
  }
  return "en";
}

/** `remember: false` applies the language without recording a local choice (used for the saved preference). */
export function setLocale(l: Locale, remember = true): void {
  if (remember) {
    try {
      window.localStorage.setItem(STORAGE_KEY, l);
    } catch {
      /* ignore */
    }
  }
  void i18n.changeLanguage(l);
}

void i18n.use(initReactI18next).init({
  resources: {
    en: { translation: deepMerge(en, enExtra) },
    he: { translation: deepMerge(deepMerge(he, heFill), heExtra) },
    ar: { translation: deepMerge(deepMerge(ar, arFill), arExtra) },
  },
  lng: initialLocale(),
  fallbackLng: "en",
  interpolation: { escapeValue: false },
  returnNull: false,
});

i18n.on("languageChanged", applyDocumentLocale);
applyDocumentLocale(i18n.language);

export function intlLocale(l: string): string {
  return l === "he" ? "he-IL" : l;
}

export { i18n };
