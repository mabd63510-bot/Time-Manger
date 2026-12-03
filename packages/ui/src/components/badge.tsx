import type { StatusKey } from "@time-manger/design-tokens";
import type { HTMLAttributes, ReactNode } from "react";
import { cn } from "../lib/cn";
import { statusToneClasses } from "./status-tones";

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  tone?: "neutral" | StatusKey;
  icon?: ReactNode;
}

export function Badge({ tone = "neutral", icon, className, children, ...props }: BadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap",
        tone === "neutral" ? "border border-subtle bg-surface text-ink" : statusToneClasses[tone],
        className,
      )}
      {...props}
    >
      {icon ? (
        <span aria-hidden="true" className="inline-flex">
          {icon}
        </span>
      ) : null}
      {children}
    </span>
  );
}
