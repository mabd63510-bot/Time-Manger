import { Button, cn } from "@time-manger/ui";
import { Ban, CircleCheck, Hourglass, LoaderCircle, ShieldAlert, TriangleAlert } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useFormat } from "../../i18n/useFormat";
import { REASON_IMPORTED, type PendingCard } from "../../lib/astaChat";
import { astaConfirmBox, astaImportedWarning } from "../../lib/tokens-pending";

const stateMeta = {
  waiting: { icon: Hourglass, cls: "" },
  confirming: { icon: LoaderCircle, cls: "" },
  executed: { icon: CircleCheck, cls: "bg-status-completed-soft text-status-completed" },
  canceled: { icon: Ban, cls: "bg-status-canceled-soft text-status-canceled" },
  failed: { icon: TriangleAlert, cls: "bg-status-missed-soft text-status-missed" },
} as const;

/**
 * An action ASTA wants to perform. Nothing happens until the user confirms. Everything here is plain text:
 * the summary, targets and arguments come from the model and may derive from imported (untrusted) content.
 */
export function PendingCardView({ card, onConfirm, onCancel, onEdit }: { card: PendingCard; onConfirm: () => void; onCancel: () => void; onEdit?: () => void }) {
  const { t } = useTranslation();
  const fmt = useFormat();
  const { action, state } = card;
  const meta = stateMeta[state];
  const Icon = meta.icon;
  const open = state === "waiting";
  const imported = action.from_imported_content || action.reasons.includes(REASON_IMPORTED);
  const otherReasons = action.reasons.filter((r) => r !== REASON_IMPORTED);

  return (
    <section
      aria-label={t("asta.pending.title")}
      data-testid="pending-card"
      data-state={state}
      className={cn("space-y-2 rounded-md p-3 text-sm", state === "waiting" || state === "confirming" ? astaConfirmBox : `border border-subtle ${meta.cls}`)}
    >
      <p className="flex items-center gap-1.5 font-semibold">
        <Icon aria-hidden="true" className={cn("size-4 shrink-0", state === "confirming" && "animate-spin motion-reduce:animate-none")} />
        {t(`asta.pending.state.${state}`)}
      </p>
      <p dir="auto" className="font-medium break-words whitespace-pre-wrap">
        {action.summary}
      </p>

      {imported ? (
        <p role="note" className={cn("flex items-start gap-1.5 rounded-md p-2", astaImportedWarning)} data-testid="pending-imported-warning">
          <ShieldAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          <span>{t("asta.pending.imported")}</span>
        </p>
      ) : null}

      {otherReasons.length > 0 ? (
        <div>
          <p className="font-medium">{t("asta.pending.reasons")}</p>
          <ul className="list-disc ps-5">
            {otherReasons.map((r) => (
              <li key={r}>{t(`asta.pending.reason.${r}`, { defaultValue: r })}</li>
            ))}
          </ul>
        </div>
      ) : null}

      {action.targets.length > 0 ? (
        <div>
          <p className="font-medium">{t("asta.pending.targets")}</p>
          <ul className="list-disc ps-5">
            {action.targets.map((x, i) => (
              <li key={`${i}-${x}`} dir="auto" className="break-words">
                {x}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <details>
        <summary className="cursor-pointer font-medium">{t("asta.pending.details")}</summary>
        <p className="mt-1 text-xs">
          {t("asta.pending.tool")}: <code dir="ltr">{action.tool}</code>
        </p>
        <pre dir="ltr" className="mt-1 max-h-40 overflow-auto rounded-sm bg-surface p-2 text-xs whitespace-pre-wrap break-words text-ink">
          {JSON.stringify(action.arguments, null, 2)}
        </pre>
      </details>

      {state === "failed" && card.error ? (
        <p role="alert" dir="auto" className="break-words">
          {card.error}
        </p>
      ) : null}

      {open ? (
        <>
          <p className="font-medium">{t("asta.pending.ask")}</p>
          <p className="text-xs">{t("asta.pending.expires", { when: fmt.dayTime(action.expires_at) })}</p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={onConfirm}>
              {t("asta.pending.confirm")}
            </Button>
            {onEdit ? (
              <Button size="sm" variant="secondary" onClick={onEdit}>
                {t("asta.pending.edit")}
              </Button>
            ) : null}
            <Button size="sm" variant="ghost" onClick={onCancel}>
              {t("asta.pending.cancel")}
            </Button>
          </div>
        </>
      ) : null}
    </section>
  );
}
