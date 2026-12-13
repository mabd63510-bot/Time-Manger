import type { CategoryOut } from "@time-manger/contracts";
import { cn } from "@time-manger/ui";
import { categorySolidClass } from "../lib/categoryStyle";
import { CategoryIcon } from "./CategoryIcon";
import { categoryClass } from "../lib/tokens-pending";

/**
 * Category chip: color + icon + the category NAME (never color alone). `solid` is the strong chip on
 * task cards ("Tinted blocks"); without a category it is grey with a dashed line.
 */
export function CategoryBadge({
  category,
  label,
  className,
  variant = "soft",
}: {
  category?: CategoryOut | undefined;
  label?: string;
  className?: string;
  variant?: "soft" | "solid";
}) {
  const name = category?.name ?? label ?? "";
  return (
    <span
      data-testid="category-badge"
      data-color={category?.color_token ?? "none"}
      className={cn(
        "inline-flex max-w-full items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold",
        variant === "solid" ? categorySolidClass(category?.color_token) : cn("border border-subtle", categoryClass(category?.color_token)),
        !category && "border-dashed",
        className,
      )}
    >
      <CategoryIcon name={category?.icon} className="size-3.5 shrink-0" />
      {/* Long names wrap inside the chip instead of pushing what is next to it off the line. */}
      <span dir="auto" className="min-w-0 [overflow-wrap:anywhere]">
        {name}
      </span>
    </span>
  );
}
