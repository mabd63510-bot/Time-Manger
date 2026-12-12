import type { ReactNode } from "react";
import { cn } from "../lib/cn";

export interface PageHeaderProps {
  /** Optional: the app shell normally renders the page h1 in the top bar. */
  title?: string;
  description?: string;
  actions?: ReactNode;
  /** Extra classes for the description, e.g. "max-md:hidden" to drop it on phones. */
  descriptionClassName?: string;
  className?: string;
}

export function PageHeader({ title, description, actions, className, descriptionClassName }: PageHeaderProps) {
  return (
    <div className={cn("flex flex-wrap items-start justify-between gap-3", className)}>
      <div className="min-w-0">
        {title ? <h1 className="text-2xl font-semibold text-ink">{title}</h1> : null}
        {description ? <p className={cn("max-w-prose text-sm text-ink", descriptionClassName)}>{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}
