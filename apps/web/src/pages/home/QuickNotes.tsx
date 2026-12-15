import { api, type NoteListItem } from "@time-manger/contracts";
import { Button, Card, CardTitle, Input, Label, Textarea } from "@time-manger/ui";
import { Pencil, Pin, Plus, Search, Trash2 } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { ConfirmDialog, InlineError } from "../../components/common";
import { NoteDialog } from "../../components/NoteDialog";
import { errorMessage, useResource } from "../../data/useResource";
import { onDataChanged } from "../../data/events";
import { useFormat } from "../../i18n/useFormat";
import { splitQuickNote } from "../../lib/quickNote";

const PAGE = 4;


/**
 * Home's notes (the separate Notes page was removed, 2026-12-15): type and save, the last few notes
 * (pinned first), search, and open / edit / delete. Folder, tags and pin are in the full note window.
 */
export function QuickNotes() {
  const { t } = useTranslation();
  const fmt = useFormat();
  const [text, setText] = useState("");
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [shown, setShown] = useState(PAGE);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<NoteListItem | "new" | null>(null);
  const [deleting, setDeleting] = useState<NoteListItem | null>(null);

  useEffect(() => {
    const id = window.setTimeout(() => setSearch(query.trim()), 250);
    return () => window.clearTimeout(id);
  }, [query]);
  const notes = useResource(() => api.notes.list({ q: search }), [search]);
  // ASTA can add notes too: show them without a reload.
  useEffect(() => onDataChanged(() => notes.reload()), [notes]);
  const items = notes.data?.items ?? [];

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!text.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      const n = await api.notes.create(splitQuickNote(text));
      setText("");
      setSaved(n.title);
      notes.reload();
    } catch (ex) {
      setError(errorMessage(ex));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!deleting) return;
    try {
      await api.notes.remove(deleting.id);
      setDeleting(null);
      notes.reload();
    } catch (ex) {
      setDeleting(null);
      setError(errorMessage(ex));
    }
  }

  return (
    <Card data-testid="quick-notes" className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <CardTitle as="h2">{t("home.quickNote")}</CardTitle>
        <Button size="sm" variant="ghost" onClick={() => setEditing("new")}>
          <Plus aria-hidden="true" className="size-4" />
          {t("home.fullNote")}
        </Button>
      </div>
      <form className="space-y-2" onSubmit={(e) => void save(e)}>
        <Label htmlFor="quick-note" className="sr-only">
          {t("home.quickNote")}
        </Label>
        <Textarea
          id="quick-note"
          dir="auto"
          rows={2}
          maxLength={20_000}
          placeholder={t("home.quickNotePlaceholder")}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            // Ctrl/Cmd+Enter saves; Enter alone adds a line
            if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) void save(e);
          }}
        />
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs text-ink-muted">{t("home.quickNoteHint")}</p>
          <Button type="submit" size="sm" disabled={busy || !text.trim()}>
            {t("home.saveNote")}
          </Button>
        </div>
      </form>
      {saved ? (
        <p role="status" className="text-sm">
          {t("home.noteSaved", { title: saved })}
        </p>
      ) : null}
      {error ? <InlineError>{error}</InlineError> : null}

      <div className="relative">
        <Search aria-hidden="true" className="pointer-events-none absolute start-3 top-2.5 size-4 text-ink-muted" />
        <Input type="search" dir="auto" className="h-9 ps-9" aria-label={t("notes.search")} placeholder={t("notes.search")} value={query} onChange={(e) => setQuery(e.target.value)} />
      </div>
      {notes.data && items.length === 0 ? <p className="text-sm text-ink-muted">{search ? t("notes.noMatch") : t("home.noNotes")}</p> : null}
      <ul className="divide-y divide-subtle" aria-label={t("home.recentNotes")}>
        {items.slice(0, shown).map((n) => (
          <li key={n.id} data-testid="note-row" className="flex items-start gap-2 py-2">
            <button type="button" className="min-w-0 flex-1 rounded-md text-start focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus" onClick={() => setEditing(n)} aria-label={t("home.openNote", { title: n.title })}>
              <span className="flex items-center gap-1 text-sm font-medium">
                {n.pinned ? <Pin aria-label={t("notes.pinned")} className="size-3.5 shrink-0 text-accent" /> : null}
                <span dir="auto" className="truncate">
                  {n.title}
                </span>
              </span>
              {n.excerpt ? (
                <span dir="auto" className="line-clamp-1 block text-xs text-ink-muted">
                  {n.excerpt}
                </span>
              ) : null}
              <span className="block text-xs text-ink-muted">{fmt.dayTime(n.updated_at)}</span>
            </button>
            <Button size="sm" variant="ghost" className="size-8 shrink-0 p-0" aria-label={t("home.editNote", { title: n.title })} title={t("common.edit")} onClick={() => setEditing(n)}>
              <Pencil aria-hidden="true" className="size-4" />
            </Button>
            <Button size="sm" variant="ghost" className="size-8 shrink-0 p-0" aria-label={t("home.deleteNote", { title: n.title })} title={t("common.delete")} onClick={() => setDeleting(n)}>
              <Trash2 aria-hidden="true" className="size-4" />
            </Button>
          </li>
        ))}
      </ul>
      {items.length > shown ? (
        <Button size="sm" variant="secondary" onClick={() => setShown((s) => s + 10)}>
          {t("home.moreNotes", { count: items.length - shown })}
        </Button>
      ) : null}

      <NoteDialog
        target={editing}
        onClose={() => setEditing(null)}
        onSaved={() => {
          setEditing(null);
          notes.reload();
        }}
      />
      <ConfirmDialog
        open={deleting !== null}
        title={t("notes.deleteTitle")}
        description={deleting ? t("notes.deleteText", { title: deleting.title }) : ""}
        confirmLabel={t("common.delete")}
        onCancel={() => setDeleting(null)}
        onConfirm={remove}
      />
    </Card>
  );
}
