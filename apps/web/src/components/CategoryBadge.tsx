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
        "inline-flex max-w-full items-center gap-1.5 rounded-sm border border-subtle px-2 py-0.5 text-xs font-medium",
        categoryClass(category?.color_token),
        className,
      )}
    >
      <Tag aria-hidden="true" className="size-3.5 shrink-0" />
      {/* Long names wrap inside the chip instead of pushing what is next to it off the line. */}
      <span dir="auto" className="min-w-0 [overflow-wrap:anywhere]">
        {name}
      </span>
    </span>
  );
}
