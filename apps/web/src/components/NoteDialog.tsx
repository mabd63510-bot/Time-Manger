import { ApiError, api, type NoteListItem, type NoteOut } from "@time-manger/contracts";
import { Button, Dialog, Input, Textarea } from "@time-manger/ui";
import { useEffect, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { ErrorState, Field, InlineError } from "./common";
import { errorMessage, validationMessages } from "../data/useResource";

function parseTags(text: string): string[] {
  return [...new Set(text.split(/[,\n]/).map((s) => s.trim()).filter(Boolean))];
}

/** Open, edit or write a note in full: title, text, folder, tags and pin (used by Home's Quick note). */
export function NoteDialog({ target, onClose, onSaved }: { target: NoteListItem | "new" | null; onClose: () => void; onSaved: () => void }) {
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
