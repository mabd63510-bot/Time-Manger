import { ApiError, api, type NoteListItem, type NoteOut } from "@time-manger/contracts";
import { Button, Card, CardTitle, CategoryChip, Dialog, EmptyState, Input, PageHeader, Select, Textarea } from "@time-manger/ui";
import { Pencil, Pin, PinOff, Plus, Search, StickyNote, Trash2 } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { ConfirmDialog, ErrorState, Field, InlineError } from "../components/common";
import { errorMessage, useResource, validationMessages } from "../data/useResource";
import { useFormat } from "../i18n/useFormat";

function parseTags(text: string): string[] {
  return [...new Set(text.split(/[,\n]/).map((s) => s.trim()).filter(Boolean))];
}

/** Notes. Shown as a section of the Home page (the separate Notes page was merged into Home). */
export function NotesPage({ embedded = false }: { embedded?: boolean } = {}) {
  const { t } = useTranslation();
  const fmt = useFormat();
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [folder, setFolder] = useState("");
  const [tag, setTag] = useState("");
  const [editing, setEditing] = useState<NoteListItem | "new" | null>(null);
  const [deleting, setDeleting] = useState<NoteListItem | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Debounce the full-text search so each keystroke does not hit the API.
  useEffect(() => {
    const id = window.setTimeout(() => setSearch(query.trim()), 250);
    return () => window.clearTimeout(id);
  }, [query]);

  const notes = useResource(() => api.notes.list({ q: search, folder, tag }), [search, folder, tag]);
  const folders = useResource(() => api.notes.folders(), []);
  const tags = useResource(() => api.notes.tags(), []);
  const items = notes.data?.items ?? [];

  function refresh() {
    notes.reload();
    folders.reload();
    tags.reload();
  }

  async function togglePin(n: NoteListItem) {
    setError(null);
    try {
      await api.notes.update(n.id, { pinned: !n.pinned });
      refresh();
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  async function remove() {
    if (!deleting) return;
    try {
      await api.notes.remove(deleting.id);
      setDeleting(null);
      refresh();
    } catch (e) {
      setDeleting(null);
      setError(errorMessage(e));
    }
  }

  const filtered = search !== "" || folder !== "" || tag !== "";
  return (
    <section className="space-y-4" aria-labelledby={embedded ? "notes-h" : undefined} data-testid="notes-section">
      {embedded ? (
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 id="notes-h" className="text-lg font-semibold">
              {t("nav.notes")}
            </h2>
            <p className="text-sm">{t("notes.intro")}</p>
          </div>
          <Button onClick={() => setEditing("new")}>
            <Plus aria-hidden="true" className="size-4" />
            {t("notes.new")}
          </Button>
        </div>
      ) : (
        <PageHeader
          description={t("notes.intro")}
          actions={
            <Button onClick={() => setEditing("new")}>
              <Plus aria-hidden="true" className="size-4" />
              {t("notes.new")}
            </Button>
          }
        />
      )}

      <Card>
        <form className="grid gap-3 md:grid-cols-3" role="search" aria-label={t("notes.search")} onSubmit={(e) => e.preventDefault()}>
          <Field id="note-search" label={t("notes.search")}>
            <div className="relative">
              <Search aria-hidden="true" className="pointer-events-none absolute start-3 top-3 size-4 text-ink-muted" />
              <Input id="note-search" type="search" dir="auto" className="ps-9" value={query} placeholder={t("notes.searchPlaceholder")} onChange={(e) => setQuery(e.target.value)} />
            </div>
          </Field>
          <Field id="note-folder-filter" label={t("notes.folder")}>
            <Select id="note-folder-filter" value={folder} onChange={(e) => setFolder(e.target.value)}>
              <option value="">{t("common.all")}</option>
              {(folders.data ?? []).filter((f) => f.name !== "").map((f) => (
                <option key={f.name} value={f.name}>
                  {f.name} ({f.count})
                </option>
              ))}
            </Select>
          </Field>
          <Field id="note-tag-filter" label={t("notes.tag")}>
            <Select id="note-tag-filter" value={tag} onChange={(e) => setTag(e.target.value)}>
              <option value="">{t("common.all")}</option>
              {(tags.data ?? []).map((x) => (
                <option key={x.name} value={x.name}>
                  {x.name} ({x.count})
                </option>
              ))}
            </Select>
          </Field>
        </form>
      </Card>

      {error ? <InlineError>{error}</InlineError> : null}

      {notes.error ? (
        <ErrorState error={notes.error} onRetry={refresh} />
      ) : !notes.data ? (
        <p role="status" className="text-sm">
          {t("common.loading")}
        </p>
      ) : items.length === 0 ? (
        <EmptyState
          icon={<StickyNote className="size-8" />}
          title={filtered ? t("notes.noMatch") : t("notes.noneTitle")}
          description={filtered ? t("notes.noMatchText") : t("notes.noneText")}
          action={filtered ? undefined : <Button onClick={() => setEditing("new")}>{t("notes.new")}</Button>}
        />
      ) : (
        <ul className="grid gap-3 md:grid-cols-2" aria-label={t("nav.notes")}>
          {items.map((n) => (
            <li key={n.id}>
              <Card className="flex h-full flex-col" data-testid="note-card">
                <div className="flex items-start justify-between gap-2">
                  <CardTitle as="h2">
                    <span dir="auto">{n.title}</span>
                  </CardTitle>
                  {n.pinned ? <span className="text-xs font-semibold">{t("notes.pinned")}</span> : null}
                </div>
                <p dir="auto" className="mt-2 text-sm whitespace-pre-line">
                  {n.excerpt}
                </p>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  {n.folder ? <CategoryChip label={n.folder} /> : null}
                  {n.tags.map((x) => (
                    <CategoryChip key={x} label={`#${x}`} />
                  ))}
                  <span className="ms-auto text-xs text-ink-muted">
                    {t("notes.updated")}: {fmt.dayTime(n.updated_at)}
                  </span>
                </div>
                <div className="mt-3 flex flex-wrap gap-2 border-t border-subtle pt-3">
                  <Button size="sm" variant="ghost" onClick={() => setEditing(n)}>
                    <Pencil aria-hidden="true" className="size-4" />
                    {t("common.edit")}
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => void togglePin(n)}>
                    {n.pinned ? <PinOff aria-hidden="true" className="size-4" /> : <Pin aria-hidden="true" className="size-4" />}
                    {n.pinned ? t("notes.unpin") : t("notes.pin")}
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setDeleting(n)}>
                    <Trash2 aria-hidden="true" className="size-4" />
                    {t("common.delete")}
                  </Button>
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}

      <NoteDialog
        target={editing}
        onClose={() => setEditing(null)}
        onSaved={() => {
          setEditing(null);
          refresh();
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
    </section>
  );
}

function NoteDialog({ target, onClose, onSaved }: { target: NoteListItem | "new" | null; onClose: () => void; onSaved: () => void }) {
  const { t } = useTranslation();
  const open = target !== null;
  return (
    <Dialog open={open} onClose={onClose} title={target === "new" || target === null ? t("notes.new") : t("notes.edit")}>
      {open ? <NoteForm key={target === "new" ? "new" : target.id} target={target} onClose={onClose} onSaved={onSaved} /> : null}
    </Dialog>
  );
}

function NoteForm({ target, onClose, onSaved }: { target: NoteListItem | "new"; onClose: () => void; onSaved: () => void }) {
  const { t } = useTranslation();
  const [note, setNote] = useState<NoteOut | null>(null);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [folder, setFolder] = useState(target === "new" ? "" : target.folder);
  const [tagText, setTagText] = useState(target === "new" ? "" : target.tags.join(", "));
  const [pinned, setPinned] = useState(target === "new" ? false : target.pinned);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [titleError, setTitleError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const loading = target !== "new" && note === null && !loadError;

  // The list only carries an excerpt, so the full body is fetched when editing.
  useEffect(() => {
    if (target === "new") return;
    let live = true;
    api.notes
      .get(target.id)
      .then((n) => {
        if (!live) return;
        setNote(n);
        setTitle(n.title);
        setBody(n.body);
        setFolder(n.folder);
        setTagText(n.tags.join(", "));
        setPinned(n.pinned);
      })
      .catch((e: unknown) => live && setLoadError(e));
    return () => {
      live = false;
    };
  }, [target]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setErrors([]);
    setTitleError(undefined);
    if (!title.trim()) return setTitleError(t("tasks.form.errTitleRequired"));
    const payload = { title: title.trim(), body, folder: folder.trim(), tags: parseTags(tagText), pinned };
    setBusy(true);
    try {
      if (target === "new") await api.notes.create(payload);
      else await api.notes.update(target.id, payload);
      onSaved();
    } catch (ex) {
      setErrors(ex instanceof ApiError && ex.code === "validation_error" ? validationMessages(ex) : [errorMessage(ex)]);
    } finally {
      setBusy(false);
    }
  }

  if (loadError) return <ErrorState error={loadError} />;
  return (
    <form className="space-y-3" noValidate onSubmit={(e) => void submit(e)}>
      <Field id="note-title" label={t("tasks.form.title")} error={titleError}>
        <Input id="note-title" dir="auto" autoFocus value={title} disabled={loading} onChange={(e) => setTitle(e.target.value)} />
      </Field>
      <Field id="note-body" label={t("notes.body")} hint={t("notes.markdownHint")}>
        <Textarea id="note-body" dir="auto" className="min-h-48 font-mono" value={body} disabled={loading} onChange={(e) => setBody(e.target.value)} />
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field id="note-folder" label={t("notes.folder")}>
          <Input id="note-folder" dir="auto" value={folder} onChange={(e) => setFolder(e.target.value)} />
        </Field>
        <Field id="note-tags" label={t("notes.tags")} hint={t("notes.tagsHint")}>
          <Input id="note-tags" dir="auto" value={tagText} onChange={(e) => setTagText(e.target.value)} />
        </Field>
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" className="size-4 accent-accent" checked={pinned} onChange={(e) => setPinned(e.target.checked)} />
        {t("notes.pinned")}
      </label>
      {errors.length > 0 ? <InlineError>{errors.join(" ")}</InlineError> : null}
      <div className="flex flex-wrap justify-end gap-2 border-t border-subtle pt-4">
        <Button variant="secondary" onClick={onClose}>
          {t("common.cancel")}
        </Button>
        <Button type="submit" disabled={busy || loading}>
          {t("common.save")}
        </Button>
      </div>
    </form>
  );
}
