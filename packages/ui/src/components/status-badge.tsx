import type { StatusKey } from "@time-manger/design-tokens";
import { cn } from "../lib/cn";
import { statusIcons } from "./status-icons";
import { statusToneClasses } from "./status-tones";

export interface StatusBadgeProps {
  status: StatusKey;
  /** Translated label. Status is never conveyed by color alone: icon + text always render. */
  label: string;
  className?: string;
}

export function StatusBadge({ status, label, className }: StatusBadgeProps) {
  const Icon = statusIcons[status];
  return (
    <span
      data-status={status}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap",
        statusToneClasses[status],
        className,
      )}
    >
      <Icon aria-hidden="true" className="size-3.5 shrink-0" />
      <span>{label}</span>
    </span>
  );
}
