import { api, type InboxExtractOut } from "@time-manger/contracts";
import { Button } from "@time-manger/ui";
import { Sparkles } from "lucide-react";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { useAiAvailability } from "../data/aiStatus";
import { apiErrorText } from "../lib/apiError";
import { InlineError } from "./common";

/** "Extract with AI" for one import job: ASTA reads the imported text (as data) and proposes AI Inbox items. */
export function ExtractControl({ jobId, onDone }: { jobId: string; onDone?: (r: InboxExtractOut) => void }) {
  const { t } = useTranslation();
  const { availability } = useAiAvailability();
  const [force, setForce] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<InboxExtractOut | null>(null);
  const [error, setError] = useState<string | null>(null);
  const id = useId();
  const ready = availability === "ready";

  async function run() {
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const r = await api.inbox.extract(jobId, force);
      setResult(r);
      onDone?.(r);
    } catch (e) {
      setError(apiErrorText(t, e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2" data-testid="extract-control">
      <div className="flex flex-wrap items-center gap-3">
        <Button size="sm" variant="secondary" disabled={!ready || busy} aria-describedby={`${id}-hint`} onClick={() => void run()}>
          <Sparkles aria-hidden="true" className="size-4" />
          {busy ? t("inbox.extract.running") : t("inbox.extract.button")}
        </Button>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" className="size-4 accent-accent" checked={force} onChange={(e) => setForce(e.target.checked)} />
          {t("inbox.extract.force")}
        </label>
      </div>
      <p id={`${id}-hint`} className="text-xs">
        {availability === "off"
          ? t("inbox.extract.aiOff")
          : availability === "unavailable" || availability === "error"
            ? t("inbox.extract.aiUnavailable")
            : t("inbox.extract.hint")}
      </p>
      {error ? <InlineError>{error}</InlineError> : null}
      {result ? (
        <p role="status" className="text-sm" data-testid="extract-result">
          {t("inbox.extract.result", {
            created: result.proposals_created,
            duplicates: result.duplicates,
            irrelevant: result.irrelevant,
            dropped: result.dropped,
            errors: result.errors,
          })}
          {result.truncated ? ` ${t("inbox.extract.truncated")}` : ""}
        </p>
      ) : null}
    </div>
  );
}
