import { cn, focusRing } from "../lib/cn";

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
  /** Optional accessible name when the visible label is abbreviated. */
  ariaLabel?: string;
  lang?: string;
  disabled?: boolean;
}

export interface SegmentedControlProps<T extends string> {
  options: readonly SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  "aria-label": string;
  className?: string;
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  className,
  ...rest
}: SegmentedControlProps<T>) {
  return (
    <div
      role="group"
      aria-label={rest["aria-label"]}
      className={cn("inline-flex rounded-full border border-strong bg-surface p-0.5", className)}
    >
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            lang={o.lang}
            aria-pressed={active}
            aria-label={o.ariaLabel}
            disabled={o.disabled}
            onClick={() => onChange(o.value)}
            className={cn(
              "min-h-8 min-w-9 rounded-full px-3 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-60",
              active ? "bg-accent text-on-accent" : "text-ink hover:bg-accent-soft",
              focusRing,
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
