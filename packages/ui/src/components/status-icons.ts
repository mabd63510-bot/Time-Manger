import { statusMeta, taskStatuses, type StatusKey } from "@time-manger/design-tokens";
import {
  CalendarDays,
  CircleAlert,
  CircleCheck,
  CircleDashed,
  CircleDot,
  CircleX,
  type LucideIcon,
} from "lucide-react";

const byName: Record<string, LucideIcon> = {
  CircleCheck,
  CircleDashed,
  CircleDot,
  CircleAlert,
  CircleX,
  CalendarDays,
};

/** Lucide icon per status, resolved from statusMeta (design-tokens contract). */
export const statusIcons = Object.fromEntries(
  [...taskStatuses, "event" as const].map((k) => [k, byName[statusMeta[k].icon] ?? CircleDashed]),
) as Record<StatusKey, LucideIcon>;
