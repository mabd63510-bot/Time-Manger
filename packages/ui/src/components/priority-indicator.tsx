import { ChevronDown, ChevronsUp, Equal, TriangleAlert } from "lucide-react";
import { cn } from "../lib/cn";

export type Priority = "urgent" | "high" | "medium" | "low";

const icons = { urgent: TriangleAlert, high: ChevronsUp, medium: Equal, low: ChevronDown } as const;

export interface PriorityIndicatorProps {
  level: Priority;
  /** Translated label (shown next to the icon). */
  label: string;
  className?: string;
}

export function PriorityIndicator({ level, label, className }: PriorityIndicatorProps) {
  const Icon = icons[level];
  return (
    <span
      data-priority={level}
      className={cn(
        "inline-flex items-center gap-1 text-xs text-ink",
        level === "high" || level === "urgent" ? "font-semibold" : "font-medium",
        className,
      )}
    >
      <Icon aria-hidden="true" className="size-4 shrink-0" />
      <span>{label}</span>
    </span>
  );
}
