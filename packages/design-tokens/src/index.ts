/** Single TypeScript view of the design tokens. Hex values here are for tests only;
 *  components must use CSS variables / Tailwind utilities. tokens.css is the runtime source. */

export type TaskStatus = "pending" | "in_progress" | "completed" | "missed" | "canceled";
export type StatusKey = TaskStatus | "event";

export const taskStatuses: readonly TaskStatus[] = [
  "pending",
  "in_progress",
  "completed",
  "missed",
  "canceled",
] as const;

export interface StatusMetaEntry {
  /** Used in CSS variable / Tailwind names, e.g. "in-progress". */
  cssKey: string;
  /** Lucide React component name. */
  icon: string;
  /** i18n key for the text label. */
  labelKey: string;
}

export const statusMeta: Record<StatusKey, StatusMetaEntry> = {
  completed: { cssKey: "completed", icon: "CircleCheck", labelKey: "status.completed" },
  pending: { cssKey: "pending", icon: "CircleDashed", labelKey: "status.pending" },
  in_progress: { cssKey: "in-progress", icon: "CircleDot", labelKey: "status.in_progress" },
  missed: { cssKey: "missed", icon: "CircleAlert", labelKey: "status.missed" },
  canceled: { cssKey: "canceled", icon: "CircleX", labelKey: "status.canceled" },
  event: { cssKey: "event", icon: "CalendarDays", labelKey: "status.event" },
};

/** Raw hex values (tests only). Must match tokens.css. */
export const colorTokens = {
  canvas: "#F8F6F0",
  surface: "#FFFFFF",
  borderSubtle: "#E5E1D8",
  borderStrong: "#8A8270", // proposed
  accent: "#315FAA",
  accentSoft: "#E7EFFB",
  textPrimary: "#26364A",
  textSecondary: "#697586",
  textOnAccent: "#FFFFFF",
  focus: "#315FAA",
  status: {
    completed: { fg: "#21683E", bg: "#E3F3E7" },
    pending: { fg: "#795600", bg: "#FFF2CB" },
    in_progress: { fg: "#795600", bg: "#FFE7A3" }, // bg proposed
    missed: { fg: "#A82A35", bg: "#FCE7E7" },
    canceled: { fg: "#A82A35", bg: "#F6EDED" }, // bg proposed
    event: { fg: "#315FAA", bg: "#E7EFFB" },
  },
} as const;

function channel(v: number): number {
  const s = v / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

function luminance(hex: string): number {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m || !m[1]) throw new Error(`Invalid hex color: ${hex}`);
  const n = parseInt(m[1], 16);
  return 0.2126 * channel((n >> 16) & 255) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255);
}

/** WCAG 2.x contrast ratio between two #RRGGBB colors (1 to 21). */
export function contrastRatio(fg: string, bg: string): number {
  const a = luminance(fg);
  const b = luminance(bg);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}
