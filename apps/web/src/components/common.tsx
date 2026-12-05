import { Badge, Button, Dialog, Label } from "@time-manger/ui";
import { FlaskConical, ServerOff, TriangleAlert } from "lucide-react";
import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { errorMessage, isBackendDown } from "../data/useResource";

/** Marks a widget or screen that still shows synthetic demo data. */
export function DemoBadge() {
  const { t } = useTranslation();
  return <Badge icon={<FlaskConical className="size-3.5" />}>{t("app.demoData")}</Badge>;
}

/** Error with retry. The backend-down case names the command that starts it. */
export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const { t } = useTranslation();
  const down = isBackendDown(error);
  const Icon = down ? ServerOff : TriangleAlert;
  return (
    <div role="alert" className="flex flex-col items-start gap-2 rounded-lg border border-status-missed bg-status-missed-soft p-4 text-status-missed">
      <p className="flex items-center gap-2 text-base font-semibold">
        <Icon aria-hidden="true" className="size-5 shrink-0" />
        {down ? t("error.backendDownTitle") : t("error.loadFailed")}
      </p>
      <p className="text-sm">
        {down ? (
          <>
            {t("error.backendDownText")} <code className="rounded-sm bg-surface px-1 text-ink">pnpm api</code>
          </>
        ) : (
          errorMessage(error)
        )}
      </p>
      {onRetry ? (
        <Button variant="secondary" size="sm" onClick={onRetry}>
          {t("common.retry")}
        </Button>
      ) : null}
    </div>
  );
}

/** Inline error for a failed action (save, transition, ...). */
export function InlineError({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="flex items-start gap-2 rounded-md border border-status-missed bg-status-missed-soft p-2 text-sm text-status-missed">
      <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      <span>{children}</span>
    </p>
  );
}

export function Field({
  id,
  label,
  error,
  hint,
  children,
  className,
}: {
  id: string;
  label: string;
  error?: string | undefined;
  hint?: string | undefined;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={className ? `space-y-1 ${className}` : "space-y-1"}>
      <Label htmlFor={id}>{label}</Label>
      {children}
      {hint ? (
        <p id={`${id}-hint`} className="text-xs text-ink-muted">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={`${id}-err`} role="alert" className="text-xs font-medium text-status-missed">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/** Confirmation before a destructive action. `children` can hold extra choices. */
export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  onConfirm,
  onCancel,
  children,
  extraActions,
}: {
  open: boolean;
  title: string;
  description?: string;
  confirmLabel: string;
  onConfirm: () => Promise<void> | void;
  onCancel: () => void;
  children?: ReactNode;
  extraActions?: ReactNode;
}) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  async function confirm() {
    setBusy(true);
    try {
      await onConfirm();
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog
      open={open}
      onClose={onCancel}
      title={title}
      {...(description ? { description } : {})}
      footer={
        <>
          <Button variant="secondary" onClick={onCancel}>
            {t("common.cancel")}
          </Button>
          {extraActions}
          <Button disabled={busy} onClick={() => void confirm()}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      {children}
    </Dialog>
  );
}
