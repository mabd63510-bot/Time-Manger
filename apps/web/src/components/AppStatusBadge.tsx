import { statusMeta, type StatusKey } from "@time-manger/design-tokens";
import { StatusBadge } from "@time-manger/ui";
import { useTranslation } from "react-i18next";

/** StatusBadge with the translated label from statusMeta. */
export function AppStatusBadge({
  status,
  labelKey,
  className,
}: {
  status: StatusKey;
  /** Override for API states with their own wording (work session "planned"). */
  labelKey?: string;
  className?: string;
}) {
  const { t } = useTranslation();
  return <StatusBadge status={status} label={t(labelKey ?? statusMeta[status].labelKey)} className={className} />;
}
