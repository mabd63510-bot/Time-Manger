import { api, type DocumentOut, type FinderOut, type ImportJobList, type ImportJobOut } from "@time-manger/contracts";
import { Button, Card, CardTitle, Dialog, EmptyState, Input, PageHeader, Select, Textarea, cn } from "@time-manger/ui";
import { Ban, CalendarSearch, CircleAlert, CircleCheck, FileText, LoaderCircle, Search, Trash2, TriangleAlert, Upload, type LucideIcon } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { ConfirmDialog, ErrorState, Field, InlineError } from "../components/common";
import { EventFinderDialog } from "../components/EventFinderDialog";
import { notifyDataChanged } from "../data/events";
import { useResource, type Resource } from "../data/useResource";
import { useFormat } from "../i18n/useFormat";
import { apiErrorText, isApiCode } from "../lib/apiError";
import { extensionOf, formatBytes } from "../lib/format";
import { importClass, untrustedBox } from "../lib/tokens-pending";

const jobIcons: Record<ImportJobOut["status"], LucideIcon> = { processing: LoaderCircle, completed: CircleCheck, partial: TriangleAlert, failed: Ban };

export function DocumentsPage({ embedded = false }: { embedded?: boolean } = {}) {
  const { t, i18n } = useTranslation();
  const adapters = useResource(() => api.imports.adapters(), []);
  const jobs = useResource(() => api.imports.list(), []);
  const [q, setQ] = useState("");
  const [query, setQuery] = useState("");
  const docs = useResource(() => api.documents.list(query ? { q: query } : {}), [query]);
  const [deleting, setDeleting] = useState<DocumentOut | null>(null);
  const [viewing, setViewing] = useState<DocumentOut | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [finder, setFinder] = useState<{ found: FinderOut; source: string; n: number } | null>(null);
  const finderRuns = useRef(0);
  const [finding, setFinding] = useState(false);

  const maxBytes = adapters.data?.max_upload_bytes ?? 0;
  const extensions = [...new Set((adapters.data?.adapters ?? []).flatMap((a) => a.extensions))].sort();

  function imported(job: ImportJobOut) {
    setError(null);
    const n = (k: string) => (Array.isArray(job.result[k]) ? (job.result[k] as unknown[]).length : 0);
    setNotice(
      t("documents.imported", {
        label: job.label || job.adapter,
        documents: n("documents"),
        events: n("events"),
        proposals: n("inbox"),
        duplicates: job.items_duplicate,
        failed: job.items_failed,
      }),
    );
    // Refresh everything else that shows imported data (the "To review" list, Home, Calendar).
    notifyDataChanged();
    const docIds = Array.isArray(job.result["documents"]) ? (job.result["documents"] as string[]) : [];
    if (docIds[0]) void findInDocument(docIds[0], job.label || job.adapter);
  }

  /** After an upload: look for events in the file and open the review screen if any were found. */
  async function findInDocument(id: string, source: string) {
    setFinding(true);
    try {
      const found = await api.eventFinder.document(id);
      if (found.events.length) setFinder({ found, source, n: ++finderRuns.current });
    } catch {
      // Finding events is a bonus; the import itself already succeeded.
    } finally {
      setFinding(false);
    }
  }

  async function findInText(text: string, title: string) {
    setError(null);
    setFinding(true);
    try {
      setFinder({ found: await api.eventFinder.text(text), source: title || t("eventFinder.pastedText"), n: ++finderRuns.current });
    } catch (ex) {
      setError(apiErrorText(t, ex));
    } finally {
      setFinding(false);
    }
  }

  async function remove() {
    if (!deleting) return;
    try {
      await api.documents.remove(deleting.id);
      setNotice(t("documents.deleted", { name: deleting.filename }));
      setDeleting(null);
      docs.reload();
      jobs.reload();
    } catch (e) {
      setDeleting(null);
      setError(apiErrorText(t, e));
    }
  }

  return (
    <div className="space-y-4">
      {embedded ? <p className="text-sm">{t("documents.intro")}</p> : <PageHeader description={t("documents.intro")} />}

      <div aria-live="polite">{notice ? <p className="rounded-md border border-subtle bg-surface p-2 text-sm" data-testid="doc-notice">{notice}</p> : null}</div>
      {error ? <InlineError>{error}</InlineError> : null}
      {finding ? (
        <p role="status" className="flex items-center gap-2 rounded-md border border-subtle bg-surface p-2 text-sm" data-testid="finder-looking">
          <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
          {t("eventFinder.looking")}
        </p>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-2">
        <UploadCard maxBytes={maxBytes} extensions={extensions} onImported={imported} onError={setError} />
        <PasteCard onImported={imported} onError={setError} onFind={findInText} finding={finding} />
      </div>

      <Card className="space-y-3">
        <CardTitle>{t("documents.search")}</CardTitle>
        <form
          role="search"
          className="flex flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            setQuery(q.trim());
          }}
        >
          <div className="min-w-0 flex-1 space-y-1">
            <label htmlFor="doc-q" className="text-sm font-medium">
              {t("documents.searchLabel")}
            </label>
            <Input id="doc-q" dir="auto" value={q} placeholder={t("documents.searchPlaceholder")} onChange={(e) => setQ(e.target.value)} />
          </div>
          <Button type="submit" variant="secondary">
            <Search aria-hidden="true" className="size-4" />
            {t("documents.searchButton")}
          </Button>
          {query ? (
            <Button
              variant="ghost"
              onClick={() => {
                setQ("");
                setQuery("");
              }}
            >
              {t("documents.clearSearch")}
            </Button>
          ) : null}
        </form>

        {docs.error ? (
          <ErrorState error={docs.error} onRetry={docs.reload} />
        ) : !docs.data ? (
          <p role="status" className="text-sm">
            {t("common.loading")}
          </p>
        ) : docs.data.items.length === 0 ? (
          <EmptyState icon={<FileText className="size-8" />} title={query ? t("documents.noMatch") : t("documents.noneTitle")} description={query ? t("documents.noMatchText") : t("documents.noneText")} />
        ) : (
          <ul className="space-y-2" aria-label={t("nav.documents")}>
            {docs.data.items.map((d) => (
              <li key={d.id} data-testid="document-row" className="space-y-1 rounded-md border border-subtle bg-surface p-3 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="min-w-0 font-semibold" dir="auto">
                    <FileText aria-hidden="true" className="me-1.5 inline size-4 align-text-bottom" />
                    {d.filename}
                  </p>
                  <div className="flex gap-1">
                    <Button size="sm" variant="secondary" onClick={() => setViewing(d)}>
                      {t("documents.viewText")}
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => setDeleting(d)}>
                      <Trash2 aria-hidden="true" className="size-4" />
                      {t("common.delete")}
                    </Button>
                  </div>
                </div>
                <p className="text-xs text-ink-muted">
                  {d.mime} · {formatBytes(d.size_bytes, i18n.language)}
                  {d.page_count ? ` · ${t("documents.pages", { count: d.page_count })}` : ""}
                </p>
                {d.truncated ? (
                  <p className="flex items-center gap-1.5 text-xs font-medium text-status-pending">
                    <TriangleAlert aria-hidden="true" className="size-3.5" />
                    {t("documents.truncated")}
                  </p>
                ) : null}
                {d.snippet ? (
                  <p dir="auto" className={cn("rounded-sm p-2 text-xs break-words", untrustedBox)} data-testid="doc-snippet">
                    <span className="font-semibold">{t("inbox.untrusted")}: </span>
                    {d.snippet}
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </Card>

      <JobsCard jobs={jobs} />

      <ConfirmDialog
        open={deleting !== null}
        title={t("documents.deleteTitle")}
        description={deleting ? t("documents.deleteText", { name: deleting.filename }) : ""}
        confirmLabel={t("common.delete")}
        onCancel={() => setDeleting(null)}
        onConfirm={remove}
      />
      <TextDialog doc={viewing} onClose={() => setViewing(null)} />
      <EventFinderDialog
        key={finder?.n ?? 0}
        found={finder?.found ?? null}
        source={finder?.source ?? ""}
        onClose={() => setFinder(null)}
        onAdded={(n) => {
          setFinder(null);
          setNotice(t("eventFinder.added", { n }));
        }}
      />
    </div>
  );
}

function UploadCard({ maxBytes, extensions, onImported, onError }: { maxBytes: number; extensions: string[]; onImported: (j: ImportJobOut) => void; onError: (m: string | null) => void }) {
  const { t, i18n } = useTranslation();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [local, setLocal] = useState<string | null>(null);
  const busy = progress !== null;

  function choose(f: File | null) {
    setFile(f);
    setLocal(null);
    onError(null);
    if (!f) return;
    if (maxBytes && f.size > maxBytes) setLocal(t("documents.tooBig", { size: formatBytes(f.size, i18n.language), max: formatBytes(maxBytes, i18n.language) }));
    else if (extensions.length && !extensions.includes(extensionOf(f.name))) setLocal(t("documents.badType", { ext: extensionOf(f.name) || f.name }));
  }

  async function upload(e: FormEvent) {
    e.preventDefault();
    if (!file || local) return;
    onError(null);
    setProgress(0);
    try {
      const job = await api.imports.file(file, file.name, setProgress);
      setFile(null);
      if (input.current) input.current.value = "";
      onImported(job);
    } catch (ex) {
      onError(isApiCode(ex, "empty_input", "file_unreadable") ? t("documents.fileEmpty") : apiErrorText(t, ex));
    } finally {
      setProgress(null);
    }
  }

  return (
    <Card className="space-y-3">
      <CardTitle className="flex items-center gap-2">
        <Upload aria-hidden="true" className="size-5" />
        {t("documents.upload")}
      </CardTitle>
      <p className="text-sm">{t("documents.uploadText")}</p>
      <ul className="text-xs text-ink-muted">
        <li>{t("documents.formats", { list: extensions.join(" ") })}</li>
        {maxBytes ? <li data-testid="max-size">{t("documents.maxSize", { size: formatBytes(maxBytes, i18n.language) })}</li> : null}
        <li>{t("documents.localOnly")}</li>
        <li>{t("integrations.files.whatsapp")}</li>
        <li>{t("integrations.files.telegram")}</li>
        <li>{t("integrations.files.audio")}</li>
      </ul>
      <form className="space-y-3" onSubmit={(e) => void upload(e)}>
        <Field id="doc-file" label={t("documents.chooseFile")} {...(local ? { error: local } : {})}>
          <input
            ref={input}
            id="doc-file"
            type="file"
            disabled={busy}
            accept={extensions.join(",")}
            aria-invalid={!!local}
            onChange={(e) => choose(e.target.files?.[0] ?? null)}
            className="block w-full rounded-md border border-strong bg-surface p-2 text-sm text-ink file:me-3 file:rounded-md file:border-0 file:bg-accent file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-on-accent"
          />
        </Field>
        {progress !== null ? (
          <div>
            <label htmlFor="doc-progress" className="text-sm font-medium">
              {t("documents.uploading", { percent: Math.round(progress * 100) })}
            </label>
            <progress id="doc-progress" className="block h-3 w-full accent-accent" max={1} value={progress} />
          </div>
        ) : null}
        <Button type="submit" disabled={!file || !!local || busy}>
          <Upload aria-hidden="true" className="size-4" />
          {t("documents.uploadButton")}
        </Button>
      </form>
    </Card>
  );
}

function PasteCard({ onImported, onError, onFind, finding }: { onImported: (j: ImportJobOut) => void; onError: (m: string | null) => void; onFind: (text: string, title: string) => Promise<void>; finding: boolean }) {
  const { t } = useTranslation();
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const [kind, setKind] = useState<"pasted_text" | "manual">("pasted_text");
  const [busy, setBusy] = useState(false);
  const [local, setLocal] = useState<string | undefined>();

  async function submit(e: FormEvent) {
    e.preventDefault();
    onError(null);
    if (!text.trim()) return setLocal(t("documents.errEmpty"));
    setLocal(undefined);
    setBusy(true);
    try {
      const job = await api.imports.text({ kind, text, title: title.trim() || null });
      setText("");
      setTitle("");
      onImported(job);
    } catch (ex) {
      onError(apiErrorText(t, ex));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="space-y-3">
      <CardTitle>{t("documents.paste")}</CardTitle>
      <p className="text-sm">{t("documents.pasteText")}</p>
      <form className="space-y-3" noValidate onSubmit={(e) => void submit(e)}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field id="paste-title" label={t("documents.pasteTitle")}>
            <Input id="paste-title" dir="auto" value={title} onChange={(e) => setTitle(e.target.value)} />
          </Field>
          <Field id="paste-kind" label={t("documents.pasteKind")}>
            <Select id="paste-kind" value={kind} onChange={(e) => setKind(e.target.value as typeof kind)}>
              <option value="pasted_text">{t("imports.adapter.pasted_text")}</option>
              <option value="manual">{t("imports.adapter.manual")}</option>
            </Select>
          </Field>
        </div>
        <Field id="paste-text" label={t("documents.pasteBody")} error={local}>
          <Textarea id="paste-text" dir="auto" rows={5} value={text} aria-invalid={!!local} onChange={(e) => setText(e.target.value)} />
        </Field>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            disabled={busy || finding}
            data-testid="find-events"
            onClick={() => {
              if (!text.trim()) return setLocal(t("documents.errEmpty"));
              setLocal(undefined);
              void onFind(text, title.trim());
            }}
          >
            <CalendarSearch aria-hidden="true" className="size-4" />
            {t("eventFinder.findButton")}
          </Button>
          <Button type="submit" disabled={busy}>
            {t("documents.pasteButton")}
          </Button>
        </div>
      </form>
    </Card>
  );
}

function JobsCard({ jobs }: { jobs: Resource<ImportJobList> }) {
  const { t } = useTranslation();
  const fmt = useFormat();
  return (
    <Card className="space-y-3">
      <CardTitle>{t("documents.jobs")}</CardTitle>
      {jobs.error ? <ErrorState error={jobs.error} onRetry={jobs.reload} /> : null}
      {jobs.data && jobs.data.items.length === 0 ? <p className="text-sm text-ink-muted">{t("documents.noJobs")}</p> : null}
      <ul className="space-y-2" aria-label={t("documents.jobs")}>
        {(jobs.data?.items ?? []).map((j) => {
          const Icon = jobIcons[j.status];
          const warnings = Object.entries(j.warnings);
          return (
            <li key={j.id} data-testid="import-job" data-status={j.status} className="space-y-2 rounded-md border border-subtle bg-surface p-3 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="min-w-0 font-semibold" dir="auto">
                  {j.label || t(`imports.adapter.${j.adapter}`, { defaultValue: j.adapter })}
                </p>
                <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold", importClass(j.status))}>
                  <Icon aria-hidden="true" className={cn("size-3.5", j.status === "processing" && "animate-spin motion-reduce:animate-none")} />
                  {t(`documents.jobStatus.${j.status}`)}
                </span>
              </div>
              <p className="text-xs text-ink-muted">
                {fmt.dayTime(j.started_at)} · {t(`imports.adapter.${j.adapter}`, { defaultValue: j.adapter })} ·{" "}
                {t("documents.jobCounts", { created: j.items_created, duplicates: j.items_duplicate, failed: j.items_failed, total: j.items_total })}
              </p>
              {j.error_code ? (
                <p role="note" className="flex items-center gap-1.5 text-xs font-medium text-status-missed">
                  <CircleAlert aria-hidden="true" className="size-3.5" />
                  {t(`apiError.${j.error_code}`, { defaultValue: j.error_code })}
                </p>
              ) : null}
              {warnings.length > 0 ? (
                <ul className="space-y-0.5 text-xs" aria-label={t("documents.warnings")}>
                  {warnings.map(([code, n]) => (
                    <li key={code} className="flex items-center gap-1.5">
                      <TriangleAlert aria-hidden="true" className="size-3.5 shrink-0" />
                      {t(`imports.warning.${code}`, { defaultValue: code })} ({n})
                    </li>
                  ))}
                </ul>
              ) : null}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

function TextDialog({ doc, onClose }: { doc: DocumentOut | null; onClose: () => void }) {
  const { t } = useTranslation();
  const detail = useResource(() => (doc ? api.documents.get(doc.id) : Promise.resolve(null)), [doc?.id]);
  return (
    <Dialog
      open={doc !== null}
      onClose={onClose}
      title={doc?.filename ?? ""}
      description={t("documents.textUntrusted")}
      className="w-[min(48rem,calc(100vw-1.5rem))]"
      footer={
        <Button variant="secondary" onClick={onClose}>
          {t("common.close")}
        </Button>
      }
    >
      {detail.error ? <ErrorState error={detail.error} onRetry={detail.reload} /> : null}
      {doc && detail.data && detail.data.id === doc.id ? (
        <pre dir="auto" tabIndex={0} aria-label={t("documents.extractedText")} className={cn("max-h-96 overflow-auto rounded-md p-3 text-sm break-words whitespace-pre-wrap", untrustedBox)}>
          {detail.data.extracted_text}
        </pre>
      ) : (
        <p role="status" className="text-sm">
          {t("common.loading")}
        </p>
      )}
    </Dialog>
  );
}
