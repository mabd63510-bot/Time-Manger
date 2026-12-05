import { ApiError, api, type InboxEdit, type InboxOut } from "@time-manger/contracts";
import { Button, Dialog, Input, Select, Textarea } from "@time-manger/ui";
import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Field, InlineError } from "../../components/common";
import { usePrefs } from "../../data/prefs";
import { validationMessages } from "../../data/useResource";
import { apiErrorText } from "../../lib/apiError";
import { buildInboxEdit, inboxToForm, type InboxFormValues, type InboxKind } from "../../lib/inboxForm";

const KINDS: InboxKind[] = ["task", "event", "note", "unclassified"];

export function InboxEditDialog({ item, onClose, onSaved }: { item: InboxOut | null; onClose: () => void; onSaved: () => void }) {
  const { t } = useTranslation();
  return (
    <Dialog open={item !== null} onClose={onClose} title={t("inbox.editTitle")} description={t("inbox.editText")}>
      {item ? <EditForm key={item.id} item={item} onClose={onClose} onSaved={onSaved} /> : null}
    </Dialog>
  );
}

function EditForm({ item, onClose, onSaved }: { item: InboxOut; onClose: () => void; onSaved: () => void }) {
  const { t } = useTranslation();
  const { timeZone } = usePrefs();
  const [v, setV] = useState<InboxFormValues>(() => inboxToForm(item, timeZone));
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof InboxFormValues>(k: K, val: InboxFormValues[K]) => setV((x) => ({ ...x, [k]: val }));

  async function submit(e: FormEvent) {
    e.preventDefault();
    const built = buildInboxEdit(item, v, timeZone);
    if (!built.ok) return setErrors(built.errors.map((k) => t(k)));
    setErrors([]);
    setBusy(true);
    try {
      await api.inbox.edit(item.id, built.edit as InboxEdit);
      onSaved();
    } catch (ex) {
      setErrors(ex instanceof ApiError && ex.code === "validation_error" ? validationMessages(ex) : [apiErrorText(t, ex)]);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="space-y-3" noValidate onSubmit={(e) => void submit(e)}>
      <Field id="ib-kind" label={t("inbox.field.classification")}>
        <Select id="ib-kind" value={v.classification} onChange={(e) => set("classification", e.target.value as InboxKind)}>
          {KINDS.map((k) => (
            <option key={k} value={k}>
              {t(`inbox.kind.${k}`)}
            </option>
          ))}
        </Select>
      </Field>
      <Field id="ib-title" label={t("tasks.form.title")}>
        <Input id="ib-title" dir="auto" value={v.title} onChange={(e) => set("title", e.target.value)} />
      </Field>

      {v.classification === "task" ? (
        <>
          <Field id="ib-desc" label={t("tasks.form.description")}>
            <Textarea id="ib-desc" dir="auto" value={v.description} onChange={(e) => set("description", e.target.value)} />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field id="ib-priority" label={t("tasks.priority")}>
              <Select id="ib-priority" value={v.priority} onChange={(e) => set("priority", e.target.value)}>
                {["low", "medium", "high", "urgent"].map((p) => (
                  <option key={p} value={p}>
                    {t(`priority.${p}`)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field id="ib-est" label={t("tasks.form.estimate")}>
              <Input id="ib-est" inputMode="numeric" value={v.estimatedMinutes} onChange={(e) => set("estimatedMinutes", e.target.value)} />
            </Field>
            <Field id="ib-ddate" label={t("inbox.field.deadline_date")} hint={t("inbox.deadlineDateHint")}>
              <Input id="ib-ddate" type="date" value={v.deadlineDate} onChange={(e) => set("deadlineDate", e.target.value)} />
            </Field>
            <Field id="ib-dat" label={t("inbox.field.deadline_at")} hint={t("tasks.form.deadlineHint", { tz: timeZone })}>
              <Input id="ib-dat" type="datetime-local" value={v.deadlineAt} onChange={(e) => set("deadlineAt", e.target.value)} />
            </Field>
          </div>
        </>
      ) : null}

      {v.classification === "event" ? (
        <>
          <Field id="ib-desc" label={t("tasks.form.description")}>
            <Textarea id="ib-desc" dir="auto" value={v.description} onChange={(e) => set("description", e.target.value)} />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field id="ib-start" label={t("calendar.form.start")} hint={t("tasks.form.deadlineHint", { tz: timeZone })}>
              <Input id="ib-start" type="datetime-local" value={v.startAt} onChange={(e) => set("startAt", e.target.value)} />
            </Field>
            <Field id="ib-end" label={t("calendar.form.end")}>
              <Input id="ib-end" type="datetime-local" value={v.endAt} onChange={(e) => set("endAt", e.target.value)} />
            </Field>
          </div>
          <Field id="ib-loc" label={t("calendar.form.location")}>
            <Input id="ib-loc" dir="auto" value={v.location} onChange={(e) => set("location", e.target.value)} />
          </Field>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" className="size-4 accent-accent" checked={v.isFixed} onChange={(e) => set("isFixed", e.target.checked)} />
            {t("calendar.form.fixed")}
          </label>
        </>
      ) : null}

      {v.classification === "note" ? (
        <>
          <Field id="ib-body" label={t("notes.body")}>
            <Textarea id="ib-body" dir="auto" rows={6} value={v.body} onChange={(e) => set("body", e.target.value)} />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field id="ib-folder" label={t("notes.folder")}>
              <Input id="ib-folder" dir="auto" value={v.folder} onChange={(e) => set("folder", e.target.value)} />
            </Field>
            <Field id="ib-tags" label={t("notes.tags")} hint={t("notes.tagsHint")}>
              <Input id="ib-tags" dir="auto" value={v.tags} onChange={(e) => set("tags", e.target.value)} />
            </Field>
          </div>
        </>
      ) : null}

      {errors.length > 0 ? (
        <InlineError>
          {errors.map((m) => (
            <span key={m} className="block">
              {m}
            </span>
          ))}
        </InlineError>
      ) : null}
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
