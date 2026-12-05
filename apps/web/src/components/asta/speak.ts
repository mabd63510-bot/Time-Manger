/** Spoken replies through the browser's speechSynthesis (local voices; nothing leaves the device through us). */
export const speechSupported = (): boolean => typeof window !== "undefined" && "speechSynthesis" in window && typeof SpeechSynthesisUtterance !== "undefined";

export function speak(text: string, lang: string): void {
  if (!speechSupported() || !text.trim()) return;
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = lang;
  window.speechSynthesis.speak(u);
}

export function stopSpeaking(): void {
  if (speechSupported()) window.speechSynthesis.cancel();
}

/** BCP-47 tag for the UI language. */
export const speechLang = (locale: string): string => (locale === "he" ? "he-IL" : locale === "ar" ? "ar" : "en-US");
