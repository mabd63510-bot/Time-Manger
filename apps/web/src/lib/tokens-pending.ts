/**
 * Single place that maps UI states to the design tokens added in the designer's token batch
 * (category-1..8, inbox/kind/reminder/import states, ASTA confirmation, untrusted content, recording,
 * AI off/unavailable, chart series).
 *
 * Every entry has a `live` class set (the planned token names) and a `fallback` built only from tokens
 * that existed before. `TOKENS_LANDED` selects which one is used, so switching is one line. A unit test
 * (tokens-pending.test.ts) checks that every live token exists in packages/design-tokens/src/theme.css
 * whenever the flag is true. Class names are written out in full so Tailwind can see them.
 * No colors are defined here, only token class names.
 */
export const TOKENS_LANDED = true;

interface Pair {
  live: string;
  fallback: string;
}

const pick = (p: Pair): string => (TOKENS_LANDED ? p.live : p.fallback);

const NEUTRAL = "border border-subtle bg-surface text-ink";

const CATEGORY: Pair[] = [
  { live: "bg-category-1-soft text-category-1", fallback: "bg-accent-soft text-ink" },
  { live: "bg-category-2-soft text-category-2", fallback: "bg-accent-soft text-ink" },
  { live: "bg-category-3-soft text-category-3", fallback: "bg-accent-soft text-ink" },
  { live: "bg-category-4-soft text-category-4", fallback: "bg-accent-soft text-ink" },
  { live: "bg-category-5-soft text-category-5", fallback: "bg-accent-soft text-ink" },
  { live: "bg-category-6-soft text-category-6", fallback: "bg-accent-soft text-ink" },
  { live: "bg-category-7-soft text-category-7", fallback: "bg-accent-soft text-ink" },
  { live: "bg-category-8-soft text-category-8", fallback: "bg-accent-soft text-ink" },
];

/** Classes for a category chip. Unknown or missing tokens get the neutral chip. The name is always shown too. */
export function categoryClass(token: string | null | undefined): string {
  const m = /^category-([1-8])$/.exec(token ?? "");
  return m ? pick(CATEGORY[Number(m[1]) - 1]!) : "bg-canvas text-ink";
}

export const CATEGORY_TOKENS = ["category-1", "category-2", "category-3", "category-4", "category-5", "category-6", "category-7", "category-8"] as const;
export type CategoryToken = (typeof CATEGORY_TOKENS)[number];

const INBOX_STATUS = {
  pending_review: { live: "bg-inbox-pending-review-soft text-inbox-pending-review", fallback: "bg-status-pending-soft text-status-pending" },
  approved: { live: "bg-inbox-approved-soft text-inbox-approved", fallback: "bg-status-completed-soft text-status-completed" },
  rejected: { live: "bg-inbox-rejected-soft text-inbox-rejected", fallback: "bg-status-canceled-soft text-status-canceled" },
} satisfies Record<string, Pair>;
export const inboxStatusClass = (s: keyof typeof INBOX_STATUS): string => pick(INBOX_STATUS[s]);

const KIND = {
  task: { live: "bg-kind-task-soft text-kind-task", fallback: "bg-accent-soft text-ink" },
  event: { live: "bg-kind-event-soft text-kind-event", fallback: "bg-status-event-soft text-status-event" },
  note: { live: "bg-kind-note-soft text-kind-note", fallback: "bg-neutral-soft text-ink" },
  unclassified: { live: "bg-inbox-unclassified-soft text-inbox-unclassified", fallback: "bg-neutral-soft text-ink" },
} satisfies Record<string, Pair>;
export const kindClass = (k: keyof typeof KIND): string => pick(KIND[k]);

const REMINDER = {
  active: { live: "bg-reminder-active-soft text-reminder-active", fallback: "bg-accent-soft text-ink" },
  snoozed: { live: "bg-reminder-snoozed-soft text-reminder-snoozed", fallback: "bg-status-pending-soft text-status-pending" },
  dismissed: { live: "bg-reminder-dismissed-soft text-reminder-dismissed", fallback: "bg-status-canceled-soft text-status-canceled" },
} satisfies Record<string, Pair>;
export const reminderClass = (s: keyof typeof REMINDER): string => pick(REMINDER[s]);

const IMPORT = {
  processing: { live: "bg-import-processing-soft text-import-processing", fallback: "bg-status-in-progress-soft text-status-in-progress" },
  completed: { live: "bg-import-completed-soft text-import-completed", fallback: "bg-status-completed-soft text-status-completed" },
  partial: { live: "bg-import-partial-soft text-import-partial", fallback: "bg-status-pending-soft text-status-pending" },
  failed: { live: "bg-import-failed-soft text-import-failed", fallback: "bg-status-missed-soft text-status-missed" },
} satisfies Record<string, Pair>;
export const importClass = (s: keyof typeof IMPORT): string => pick(IMPORT[s]);

/** Imported / model-quoted text. Always labeled "untrusted" in words as well. */
export const untrustedBox = pick({
  live: "border border-untrusted-border bg-untrusted-soft text-untrusted",
  fallback: "border border-dashed border-strong bg-canvas text-ink",
});

export const astaConfirmBox = pick({
  live: "border border-asta-confirm-border bg-asta-confirm-soft text-asta-confirm",
  fallback: "border border-strong bg-accent-soft text-ink",
});

export const astaImportedWarning = pick({
  live: "border border-asta-imported-warning-border bg-asta-imported-warning-soft text-asta-imported-warning",
  fallback: "border border-status-pending bg-status-pending-soft text-status-pending",
});

export const recordingBadge = pick({
  live: "bg-recording-soft text-recording",
  fallback: "bg-status-missed-soft text-status-missed",
});
export const recordingDot = pick({ live: "bg-recording-dot", fallback: "bg-status-missed" });

export const aiOffBox = pick({
  live: "border border-subtle bg-ai-off-soft text-ai-off",
  fallback: NEUTRAL,
});
export const aiUnavailableBox = pick({
  live: "border border-subtle bg-ai-unavailable-soft text-ai-unavailable",
  fallback: "border border-status-pending bg-status-pending-soft text-status-pending",
});

/** SVG `fill-*` / `bg-*` classes for chart series. Series are also distinguished by label and pattern. */
export const chart = {
  planned: pick({ live: "fill-chart-planned", fallback: "fill-status-event" }),
  actual: pick({ live: "fill-chart-actual", fallback: "fill-status-completed" }),
  met: pick({ live: "fill-chart-met", fallback: "fill-status-completed" }),
  late: pick({ live: "fill-chart-late", fallback: "fill-status-pending" }),
  missed: pick({ live: "fill-chart-missed", fallback: "fill-status-missed" }),
  open: pick({ live: "fill-chart-open", fallback: "fill-status-event" }),
} as const;
export const chartSwatch = {
  planned: pick({ live: "bg-chart-planned", fallback: "bg-status-event" }),
  actual: pick({ live: "bg-chart-actual", fallback: "bg-status-completed" }),
  met: pick({ live: "bg-chart-met", fallback: "bg-status-completed" }),
  late: pick({ live: "bg-chart-late", fallback: "bg-status-pending" }),
  missed: pick({ live: "bg-chart-missed", fallback: "bg-status-missed" }),
  open: pick({ live: "bg-chart-open", fallback: "bg-status-event" }),
} as const;
