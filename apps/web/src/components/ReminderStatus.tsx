import type { ReminderStatus as Status } from "@time-manger/contracts";
import { cn } from "@time-manger/ui";
import { Bell, BellOff, BellRing } from "lucide-react";
import { useTranslation } from "react-i18next";
import { reminderClass } from "../lib/tokens-pending";

const icons = { active: BellRing, snoozed: Bell, dismissed: BellOff } as const;

/** Reminder state: token color + icon + text label. */
export function ReminderStatus({ status }: { status: Status }) {
  const { t } = useTranslation();
  const Icon = icons[status];
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap", reminderClass(status))}>
      <Icon aria-hidden="true" className="size-3.5" />
      {t(`reminders.status.${status}`)}
    </span>
  );
}
