import { api, type ImportJobOut, type InboxOut } from "@time-manger/contracts";
import { Badge, Button, Card, CardTitle, EmptyState, Label, PageHeader, Select, cn } from "@time-manger/ui";
import { Ban, CalendarDays, CircleCheck, CircleHelp, FileText, Hourglass, Inbox, ListChecks, Quote, type LucideIcon } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { ConfirmDialog, ErrorState, InlineError } from "../components/common";
import { ExtractControl } from "../components/ExtractControl";
import { useResource } from "../data/useResource";
import { useFormat } from "../i18n/useFormat";
import { apiErrorText } from "../lib/apiError";
import { conflictsOf, type ConflictInfo } from "../lib/conflicts";
import { evidenceFacts, evidenceQuote } from "../lib/inboxForm";
import { inboxStatusClass, kindClass, untrustedBox } from "../lib/tokens-pending";
import { ConflictDialog } from "./calendar/ScheduleDialogs";
import { InboxEditDialog } from "./inbox/InboxEditDialog";

const kindIcons: Record<InboxOut["classification"], LucideIcon> = { task: ListChecks, event: CalendarDays, note: FileText, unclassified: CircleHelp };
const statusIcons: Record<InboxOut["status"], LucideIcon> = { pending_review: Hourglass, approved: CircleCheck, rejected: Ban };

const DATE_KEYS = new Set(["deadline_at", "start_at", "end_at"]);

export function InboxPage() {
  const { t } = useTranslation();
  const [status, setStatus] = useState("pending_review");
  const [kind, setKind] = useState("all");
  const list = useResource(
    () => api.inbox.list({ ...(status !== "all" ? { status } : {}), ...(kind !== "all" ? { classification: kind } : {}) }),
    [status, kind],
  );
  const jobs = useResource(() => api.imports.list(), []);
  const [editing, setEditing] = useState<InboxOut | null>(null);
  const [rejecting, setRejecting] = useState<InboxOut | null>(null);
  const [conflicts, setConflicts] = useState<{ item: InboxOut; list: ConflictInfo[] } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const items = list.data?.items ?? [];

  async function approve(item: InboxOut, allow = false) {
    setError(null);
    setNotice(null);
    try {
      const out = await api.inbox.approve(item.id, allow ? { allow_conflict: true } : {});
      setConflicts(null);
      setNotice(t("inbox.approved", { kind: t(`inbox.kind.${out.created_entity}`), title: item.title }));
      list.reload();
    } catch (e) {
      const c = conflictsOf(e);
      if (c) setConflicts({ item, list: c });
      else setError(apiErrorText(t, e));
    }
  }

  async function reject() {
    if (!rejecting) return;
    try {
      await api.inbox.reject(rejecting.id);
      setRejecting(null);
      setNotice(t("inbox.rejected", { title: rejecting.title }));
      list.reload();
    } catch (e) {
      setRejecting(null);
      setError(apiErrorText(t, e));
    }
  }

  const finishedJobs = (jobs.data?.items ?? []).filter((j) => j.status !== "processing" && j.status !== "failed");

  return (
    <div className="space-y-4">
      <PageHeader description={t("inbox.intro")} />

      <Card className="space-y-3">
        <CardTitle>{t("inbox.extract.title")}</CardTitle>
        <p className="text-sm">{t("inbox.extract.intro")}</p>
        <ExtractPicker jobs={finishedJobs} />
      </Card>

      <Card>
        <CardTitle>{t("tasks.filters")}</CardTitle>
        <div className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div className="space-y-1">
            <Label htmlFor="ib-f-status">{t("tasks.status")}</Label>
            <Select id="ib-f-status" value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="all">{t("common.all")}</option>
              {(["pending_review", "approved", "rejected"] as const).map((s) => (
                <option key={s} value={s}>
                  {t(`inbox.status.${s}`)}
                </option>
              ))}
            </Select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="ib-f-kind">{t("inbox.field.classification")}</Label>
            <Select id="ib-f-kind" value={kind} onChange={(e) => setKind(e.target.value)}>
              <option value="all">{t("common.all")}</option>
              {(["task", "event", "note", "unclassified"] as const).map((k) => (
                <option key={k} value={k}>
                  {t(`inbox.kind.${k}`)}
                </option>
              ))}
            </Select>
          </div>
        </div>
      </Card>

      <div aria-live="polite">{notice ? <p className="rounded-md border border-subtle bg-surface p-2 text-sm">{notice}</p> : null}</div>
      {error ? <InlineError>{error}</InlineError> : null}

      {list.error ? (
        <ErrorState error={list.error} onRetry={list.reload} />
      ) : !list.data ? (
        <p role="status" className="text-sm">
          {t("common.loading")}
        </p>
      ) : items.length === 0 ? (
        <EmptyState icon={<Inbox className="size-8" />} title={t("inbox.emptyTitle")} description={t("inbox.emptyText")} action={<Link to="/documents" className="text-sm font-medium text-accent underline">{t("inbox.goDocuments")}</Link>} />
      ) : (
        <ul className="space-y-3" aria-label={t("nav.inbox")}>
          {items.map((it) => (
            <li key={it.id}>
              <InboxCard item={it} onApprove={() => void approve(it)} onEdit={() => setEditing(it)} onReject={() => setRejecting(it)} />
            </li>
          ))}
        </ul>
      )}

      <InboxEditDialog
        item={editing}
        onClose={() => setEditing(null)}
        onSaved={() => {
          setEditing(null);
          list.reload();
        }}
      />
      <ConfirmDialog
        open={rejecting !== null}
        title={t("inbox.rejectTitle")}
        description={rejecting ? t("inbox.rejectText", { title: rejecting.title }) : ""}
        confirmLabel={t("inbox.reject")}
        onCancel={() => setRejecting(null)}
        onConfirm={reject}
      />
      <ConflictDialog
        conflicts={conflicts?.list ?? null}
        onCancel={() => setConflicts(null)}
        onAnyway={() => (conflicts ? approve(conflicts.item, true) : undefined)}
      />
    </div>
  );
}

function ExtractPicker({ jobs }: { jobs: ImportJobOut[] }) {
  const { t } = useTranslation();
  const fmt = useFormat();
  const [jobId, setJobId] = useState("");
  const selected = jobId || jobs[0]?.id || "";
  if (jobs.length === 0) return <p className="text-sm text-ink-muted">{t("inbox.extract.noJobs")}</p>;
  return (
    <div className="space-y-2">
      <div className="max-w-md space-y-1">
        <Label htmlFor="ib-job">{t("inbox.extract.job")}</Label>
        <Select id="ib-job" value={selected} onChange={(e) => setJobId(e.target.value)}>
          {jobs.map((j) => (
            <option key={j.id} value={j.id}>
              {j.label || j.adapter} · {fmt.dayTime(j.started_at)}
            </option>
          ))}
        </Select>
      </div>
      {selected ? <ExtractControl key={selected} jobId={selected} /> : null}
    </div>
  );
}

function InboxCard({ item, onApprove, onEdit, onReject }: { item: InboxOut; onApprove: () => void; onEdit: () => void; onReject: () => void }) {
  const { t } = useTranslation();
  const fmt = useFormat();
  const KindIcon = kindIcons[item.classification];
  const StatusIcon = statusIcons[item.status];
  const quote = evidenceQuote(item.evidence);
  const facts = evidenceFacts(item.evidence);
  const open = item.status === "pending_review";
  const needsKind = item.classification === "unclassified";
  const payload = Object.entries(item.proposed_payload).filter(([k, v]) => k !== "title" && v !== null && v !== "" && !(Array.isArray(v) && v.length === 0));
  const aiExtracted = item.evidence["rule"] === "ai_extraction";

  return (
    <Card data-testid="inbox-item" data-status={item.status} data-kind={item.classification}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <CardTitle as="h2" className="min-w-0">
          <span dir="auto">{item.title}</span>
        </CardTitle>
        <div className="flex flex-wrap items-center gap-2">
          <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold", kindClass(item.classification))}>
            <KindIcon aria-hidden="true" className="size-3.5" />
            {t(`inbox.kind.${item.classification}`)}
          </span>
          <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold", inboxStatusClass(item.status))}>
            <StatusIcon aria-hidden="true" className="size-3.5" />
            {t(`inbox.status.${item.status}`)}
          </span>
          {aiExtracted ? <Badge>{t("inbox.aiExtracted")}</Badge> : null}
        </div>
      </div>

      {item.provenance ? (
        <p className="mt-1 text-xs text-ink-muted">
          {t("inbox.source")}: <span dir="auto">{t(`imports.adapter.${item.provenance.source}`, { defaultValue: item.provenance.source })}</span> · {t("inbox.imported")}:{" "}
          {fmt.dayTime(item.provenance.imported_at)}
        </p>
      ) : null}

      {quote ? (
        <figure className={cn("mt-3 space-y-1 rounded-md p-3 text-sm", untrustedBox)} data-testid="evidence">
          <figcaption className="flex items-center gap-1.5 text-xs font-semibold">
            <Quote aria-hidden="true" className="size-3.5" />
            {t("inbox.evidence")} · {t("inbox.untrusted")}
          </figcaption>
          <blockquote dir="auto" className="break-words whitespace-pre-wrap">
            {quote}
          </blockquote>
        </figure>
      ) : null}

      {facts.length > 0 ? (
        <dl className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs">
          {facts.map(([k, v]) => (
            <div key={k} className="flex gap-1">
              <dt className="text-ink-muted">{t(`inbox.evidenceKey.${k}`, { defaultValue: k })}:</dt>
              <dd dir="auto" className="break-words">
                {v}
              </dd>
            </div>
          ))}
        </dl>
      ) : null}

      {payload.length > 0 ? (
        <dl className="mt-3 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
          {payload.map(([k, v]) => (
            <div key={k} className="flex gap-2">
              <dt className="text-ink-muted">{t(`inbox.field.${k}`, { defaultValue: k })}</dt>
              <dd dir="auto" className="break-words">
                {DATE_KEYS.has(k) && typeof v === "string" ? fmt.dayTime(v) : typeof v === "boolean" ? (v ? t("common.yes") : t("common.no")) : Array.isArray(v) ? v.join(", ") : String(v)}
              </dd>
            </div>
          ))}
        </dl>
      ) : null}

      {open ? (
        <div className="mt-3 space-y-2">
          {needsKind ? <p className="text-xs">{t("inbox.needsKind")}</p> : null}
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={onApprove} disabled={needsKind}>
              {t("inbox.approve")}
            </Button>
            <Button size="sm" variant="secondary" onClick={onEdit}>
              {t("inbox.edit")}
            </Button>
            <Button size="sm" variant="secondary" onClick={onReject}>
              {t("inbox.reject")}
            </Button>
          </div>
        </div>
      ) : (
        <p className="mt-3 text-xs text-ink-muted">{item.resolved_at ? t("inbox.resolvedAt", { when: fmt.dayTime(item.resolved_at) }) : null}</p>
      )}
    </Card>
  );
}
