import { Tag } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "../lib/cn";

export function CategoryChip({
  label,
  icon,
  className,
}: {
  label: string;
  icon?: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-sm border border-subtle bg-canvas px-2 py-0.5 text-xs font-medium text-ink",
        className,
      )}
    >
      <span aria-hidden="true" className="inline-flex">
        {icon ?? <Tag className="size-3.5" />}
      </span>
      {label}
    </span>
  );
}
