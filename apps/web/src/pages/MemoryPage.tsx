import { api, type AiMemory, type MemoryOrigin } from "@time-manger/contracts";
import { Button, Card, Dialog, EmptyState, Input, PageHeader, Select, Textarea, cn } from "@time-manger/ui";
import { Bot, Brain, Download, FileInput, Pencil, Trash, Trash2, User, type LucideIcon } from "lucide-react";
import { useMemo, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { ConfirmDialog, ErrorState, Field, InlineError } from "../components/common";
import { useResource } from "../data/useResource";
import { useFormat } from "../i18n/useFormat";
import { apiErrorText } from "../lib/apiError";
import { downloadBlob, exportFilename } from "../lib/download";
import { filterMemories } from "../lib/memory";
import { DELETE_ALL_MEMORY_PHRASE } from "../lib/phrases";
import { untrustedBox } from "../lib/tokens-pending";

const originMeta: Record<MemoryOrigin, { icon: LucideIcon; imported: boolean }> = {
  user: { icon: User, imported: false },
  asta: { icon: Bot, imported: false },
  imported: { icon: FileInput, imported: true },
};

export function MemoryPage() {
  const { t } = useTranslation();
  const fmt = useFormat();
  const list = useResource(() => api.ai.memories(), []);
  const [q, setQ] = useState("");
  const [kind, setKind] = useState("all");
  const [origin, setOrigin] = useState("all");
  const [editing, setEditing] = useState<AiMemory | null>(null);
  const [deleting, setDeleting] = useState<AiMemory | null>(null);
  const [deleteAll, setDeleteAll] = useState(false);
  const [phrase, setPhrase] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const items = useMemo(() => list.data?.items ?? [], [list.data]);
  const kinds = useMemo(() => [...new Set(items.map((m) => m.kind))].sort(), [items]);
  const shown = useMemo(() => filterMemories(items, q, kind, origin), [items, q, kind, origin]);

  async function exportAs(fmtName: "json" | "markdown") {
    setError(null);
    try {
      const text = await api.ai.memoryExport(fmtName);
      await downloadBlob(new Blob([text], { type: fmtName === "json" ? "application/json" : "text/markdown" }), exportFilename("memory", fmtName === "json" ? "json" : "md"));
      setNotice(t("memory.exported"));
    } catch (e) {
      setError(apiErrorText(t, e));
    }
  }

  async function remove() {
    if (!deleting) return;
    try {
      await api.ai.memoryRemove(deleting.id);
      setDeleting(null);
      setNotice(t("memory.deleted"));
      list.reload();
    } catch (e) {
      setDeleting(null);
      setError(apiErrorText(t, e));
    }
  }

  async function removeAll() {
    if (phrase !== DELETE_ALL_MEMORY_PHRASE) return;
    try {
      const out = await api.ai.memoryRemoveAll();
      setDeleteAll(false);
      setPhrase("");
      setNotice(t("memory.deletedAll", { count: out.count }));
      list.reload();
    } catch (e) {
      setDeleteAll(false);
      setError(apiErrorText(t, e));
    }
  }

  return (
    <div className="space-y-4">
      <PageHeader
        description={t("memory.intro")}
        actions={
          <>
            <Button variant="secondary" onClick={() => void exportAs("json")}>
              <Download aria-hidden="true" className="size-4" />
              {t("memory.exportJson")}
            </Button>
            <Button variant="secondary" onClick={() => void exportAs("markdown")}>
              <Download aria-hidden="true" className="size-4" />
              {t("memory.exportMarkdown")}
            </Button>
            <Button variant="secondary" disabled={items.length === 0} onClick={() => setDeleteAll(true)}>
              <Trash2 aria-hidden="true" className="size-4" />
              {t("memory.deleteAll")}
            </Button>
          </>
        }
      />
      <p className="text-sm">{t("memory.privacy")}</p>

      <Card>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field id="mem-q" label={t("memory.search")}>
            <Input id="mem-q" dir="auto" type="search" value={q} onChange={(e) => setQ(e.target.value)} />
          </Field>
          <Field id="mem-kind" label={t("memory.kind")}>
            <Select id="mem-kind" value={kind} onChange={(e) => setKind(e.target.value)}>
              <option value="all">{t("common.all")}</option>
              {kinds.map((k) => (
                <option key={k} value={k}>
                  {t(`memory.kindName.${k}`, { defaultValue: k })}
                </option>
              ))}
            </Select>
          </Field>
          <Field id="mem-origin" label={t("memory.originLabel")}>
            <Select id="mem-origin" value={origin} onChange={(e) => setOrigin(e.target.value)}>
              <option value="all">{t("common.all")}</option>
              {(["user", "asta", "imported"] as const).map((o) => (
                <option key={o} value={o}>
                  {t(`memory.origin.${o}`)}
                </option>
              ))}
            </Select>
          </Field>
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
      ) : shown.length === 0 ? (
        <EmptyState
          icon={<Brain className="size-8" />}
          title={items.length === 0 ? t("memory.noneTitle") : t("memory.noMatch")}
          description={items.length === 0 ? t("memory.noneText") : t("memory.noMatchText")}
        />
      ) : (
        <ul className="space-y-3" aria-label={t("nav.memory")}>
          {shown.map((m) => {
            const meta = originMeta[m.origin] ?? originMeta.user;
            const Icon = meta.icon;
            return (
              <li key={m.id}>
                <Card className="space-y-2" data-testid="memory-item" data-origin={m.origin}>
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold",
                        meta.imported ? untrustedBox : "border border-subtle bg-surface text-ink",
                      )}
                    >
                      <Icon aria-hidden="true" className="size-3.5" />
                      {t(`memory.origin.${m.origin}`)}
                    </span>
                    <span className="text-xs text-ink-muted">{t(`memory.kindName.${m.kind}`, { defaultValue: m.kind })}</span>
                    <span className="ms-auto text-xs text-ink-muted">{fmt.day(m.created_at)}</span>
                  </div>
                  <p dir="auto" className="text-sm font-medium break-words whitespace-pre-wrap">
                    {m.text}
                  </p>
                  {m.source ? (
                    <p className="text-xs text-ink-muted">
                      {t("memory.source")}: <span dir="auto">{m.source}</span>
                    </p>
                  ) : null}
                  {meta.imported ? <p className="text-xs">{t("memory.importedNote")}</p> : null}
                  <div className="flex gap-2">
                    <Button size="sm" variant="secondary" onClick={() => setEditing(m)}>
                      <Pencil aria-hidden="true" className="size-4" />
                      {t("memory.edit")}
                    </Button>
                    <Button size="sm" variant="secondary" onClick={() => setDeleting(m)}>
                      <Trash aria-hidden="true" className="size-4" />
                      {t("memory.delete")}
                    </Button>
                  </div>
                </Card>
              </li>
            );
          })}
        </ul>
      )}

      <EditDialog
        item={editing}
        onClose={() => setEditing(null)}
        onSaved={() => {
          setEditing(null);
          setNotice(t("memory.saved"));
          list.reload();
        }}
      />
      <ConfirmDialog
        open={deleting !== null}
        title={t("memory.deleteTitle")}
        description={t("memory.deleteText")}
        confirmLabel={t("memory.delete")}
        onCancel={() => setDeleting(null)}
        onConfirm={remove}
      />
      <ConfirmDialog
        open={deleteAll}
        title={t("memory.deleteAllTitle")}
        description={t("memory.deleteAllText", { count: list.data?.total ?? items.length })}
        confirmLabel={t("memory.deleteAll")}
        onCancel={() => {
          setDeleteAll(false);
          setPhrase("");
        }}
        onConfirm={removeAll}
        confirmDisabled={phrase !== DELETE_ALL_MEMORY_PHRASE}
      >
        <Field id="mem-phrase" label={t("memory.typePhrase", { phrase: DELETE_ALL_MEMORY_PHRASE })}>
          <Input id="mem-phrase" dir="ltr" autoComplete="off" value={phrase} onChange={(e) => setPhrase(e.target.value)} />
        </Field>
      </ConfirmDialog>
    </div>
  );
}

function EditDialog({ item, onClose, onSaved }: { item: AiMemory | null; onClose: () => void; onSaved: () => void }) {
  const { t } = useTranslation();
  return (
    <Dialog open={item !== null} onClose={onClose} title={t("memory.editTitle")} description={t("memory.editText")}>
      {item ? <EditForm key={item.id} item={item} onClose={onClose} onSaved={onSaved} /> : null}
    </Dialog>
  );
}

function EditForm({ item, onClose, onSaved }: { item: AiMemory; onClose: () => void; onSaved: () => void }) {
  const { t } = useTranslation();
  const [text, setText] = useState(item.text);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!text.trim()) return setError(t("memory.errEmpty"));
    setBusy(true);
    try {
      await api.ai.memoryUpdate(item.id, { text: text.trim() });
      onSaved();
    } catch (ex) {
      setError(apiErrorText(t, ex));
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="space-y-3" noValidate onSubmit={(e) => void submit(e)}>
      <Field id="mem-text" label={t("memory.textLabel")}>
        <Textarea id="mem-text" dir="auto" rows={5} value={text} onChange={(e) => setText(e.target.value)} />
      </Field>
      {error ? <InlineError>{error}</InlineError> : null}
      <div className="flex flex-wrap justify-end gap-2 border-t border-subtle pt-4">
        <Button variant="secondary" onClick={onClose}>
          {t("common.cancel")}
        </Button>
        <Button type="submit" disabled={busy}>
          {t("common.save")}
        </Button>
      </div>
    </form>
  );
}
