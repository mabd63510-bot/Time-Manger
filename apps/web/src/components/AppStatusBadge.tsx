import { statusMeta, type StatusKey } from "@time-manger/design-tokens";
import { StatusBadge } from "@time-manger/ui";
import { useTranslation } from "react-i18next";

/** StatusBadge with the translated label from statusMeta. */
export function AppStatusBadge({ status, className }: { status: StatusKey; className?: string }) {
  const { t } = useTranslation();
  return <StatusBadge status={status} label={t(statusMeta[status].labelKey)} className={className} />;
}
