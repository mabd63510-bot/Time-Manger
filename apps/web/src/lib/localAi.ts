/**
 * The Android app's on-device AI (apps/mobile LocalAiPlugin: Gemma 4 E2B on Google LiteRT-LM)
 * and device check (AiProbePlugin). Both exist only inside the Android app; on the web and desktop
 * these return null and the card that uses them is not shown.
 */
export interface LocalAiStatus {
  modelPresent: boolean;
  modelPath: string;
  modelBytes: number;
  loaded: boolean;
  backend: string | null;
  busy: boolean;
}

export interface LocalAiAnswer {
  text: string;
  seconds: number;
  firstTokenSeconds: number | null;
  outputChars: number;
  backend: string | null;
  decodeTokensPerSecond?: number;
  decodeTokens?: number;
}

export interface PhoneCapabilities {
  device: string;
  release: string;
  totalRamMb: number;
  freeStorageMb: number;
  onDeviceModel: "gemma-4-e2b" | "gemma-3-1b" | "none";
  systemModel: "gemini-nano" | "none";
}

export interface ModelDownload {
  state: "none" | "running" | "paused" | "verifying" | "done" | "failed";
  bytes?: number;
  total?: number;
  reason?: string;
}

interface Listener {
  remove(): Promise<void>;
}

export interface LocalAiPlugin {
  status(): Promise<LocalAiStatus>;
  load(o: { backend?: "auto" | "cpu" | "gpu" }): Promise<{ backend: string; loadSeconds: number }>;
  generate(o: { prompt: string; system?: string; maxTokens?: number }): Promise<LocalAiAnswer>;
  cancel(): Promise<void>;
  unload(): Promise<void>;
  download(): Promise<{ state: ModelDownload["state"] }>;
  downloadStatus(): Promise<ModelDownload>;
  cancelDownload(): Promise<void>;
  addListener(event: "partial", fn: (e: { text: string }) => void): Promise<Listener>;
}

interface AiProbe {
  getCapabilities(): Promise<PhoneCapabilities>;
}

type Cap = { isNativePlatform?: () => boolean; Plugins?: { LocalAi?: LocalAiPlugin; AiProbe?: AiProbe } };

function cap(): Cap | undefined {
  const c = (globalThis as { Capacitor?: Cap }).Capacitor;
  return c?.isNativePlatform?.() ? c : undefined;
}

export function localAi(): LocalAiPlugin | null {
  return cap()?.Plugins?.LocalAi ?? null;
}

export function aiProbe(): AiProbe | null {
  return cap()?.Plugins?.AiProbe ?? null;
}

/** ASTA's instructions for the on-device test: short, practical, in the user's language. */
export function astaSystemPrompt(language: string, now: Date): string {
  const lang = language === "he" ? "Hebrew" : language === "ar" ? "Arabic" : "English";
  return [
    "You are ASTA, the assistant inside the Time Manger app. You help one student plan their time.",
    `Answer in ${lang}, briefly and practically, in plain words. Use short lists when you plan.`,
    "Write plain text, not Markdown: no ** or # symbols. Start list lines with \u2022 and a space.",
    `Today is ${now.toDateString()}, ${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}.`,
    "You cannot change the calendar or tasks yet; suggest what the user could add.",
  ].join("\n");
}

/** "2.6 GB" style size. */
export function gigabytes(bytes: number): string {
  return `${(bytes / 1e9).toFixed(1)} GB`;
}
