import { api, type ImportJobOut } from "@time-manger/contracts";
import { Button, Card, CardTitle, Input } from "@time-manger/ui";
import { Globe } from "lucide-react";
import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { Field, InlineError } from "../../components/common";
import { apiErrorText } from "../../lib/apiError";
import { isHttpsUrl } from "./urls";

export function UrlImportCard() {
  const { t } = useTranslation();
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [local, setLocal] = useState<string | undefined>();
  const [error, setError] = useState<string | null>(null);
  const [job, setJob] = useState<ImportJobOut | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setJob(null);
    if (!isHttpsUrl(url)) return setLocal(t("integrations.web.errUrl"));
    setLocal(undefined);
    setBusy(true);
    try {
      setJob(await api.imports.url({ url: url.trim() }));
      setUrl("");
    } catch (ex) {
      setError(apiErrorText(t, ex));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="space-y-3">
      <CardTitle className="flex items-center gap-2">
        <Globe aria-hidden="true" className="size-5" />
        {t("integrations.web.title")}
      </CardTitle>
      <p className="text-sm">{t("integrations.web.text")}</p>
      <form className="space-y-3" noValidate onSubmit={(e) => void submit(e)}>
        <Field id="web-url" label={t("integrations.web.url")} hint={t("integrations.web.hint")} error={local}>
          <Input
            id="web-url"
            type="url"
            dir="ltr"
            autoComplete="off"
            value={url}
            aria-invalid={!!local}
            aria-describedby={local ? "web-url-hint web-url-err" : "web-url-hint"}
            onChange={(e) => setUrl(e.target.value)}
          />
        </Field>
        <Button type="submit" disabled={busy}>
          {busy ? t("integrations.web.importing") : t("integrations.web.button")}
        </Button>
      </form>
      {error ? <InlineError>{error}</InlineError> : null}
      <div aria-live="polite">
        {job ? (
          <div className="space-y-1 rounded-md border border-subtle bg-surface p-2 text-sm" data-testid="web-import-result">
            <p>
              {t("integrations.web.done", { label: job.label, created: job.items_created, duplicates: job.items_duplicate, failed: job.items_failed })}
            </p>
            <p className="flex flex-wrap gap-x-4">
              <Link to="/inbox" className="font-medium text-accent underline">
                {t("integrations.web.reviewInbox")}
              </Link>
              <Link to="/documents" className="font-medium text-accent underline">
                {t("integrations.openDocuments")}
              </Link>
            </p>
          </div>
        ) : null}
      </div>
    </Card>
  );
}
