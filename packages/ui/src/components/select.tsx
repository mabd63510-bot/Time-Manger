import type { Ref, SelectHTMLAttributes } from "react";
import { cn, focusRing } from "../lib/cn";

export function Select({
  className,
  ...props
}: SelectHTMLAttributes<HTMLSelectElement> & { ref?: Ref<HTMLSelectElement> }) {
  return (
    <select
      className={cn(
        "h-10 w-full rounded-md border border-strong bg-surface px-3 text-sm text-ink disabled:cursor-not-allowed disabled:opacity-60",
        focusRing,
        className,
      )}
      {...props}
    />
  );
}
