import type { CategoryOut } from "@time-manger/contracts";
import { cn } from "@time-manger/ui";
import { Tag } from "lucide-react";
import { categoryClass } from "../lib/tokens-pending";

/** Category chip: token color + icon + the category NAME (never color alone). */
export function CategoryBadge({ category, label, className }: { category?: CategoryOut | undefined; label?: string; className?: string }) {
  const name = category?.name ?? label ?? "";
  return (
    <span
      data-testid="category-badge"
      className={cn(
        "inline-flex items-center gap-1.5 rounded-sm border border-subtle px-2 py-0.5 text-xs font-medium",
        categoryClass(category?.color_token),
        className,
      )}
    >
      <Tag aria-hidden="true" className="size-3.5" />
      <span dir="auto">{name}</span>
    </span>
  );
}
