import { api, type CategoryOut } from "@time-manger/contracts";
import { Button, Card, CardTitle, Dialog, Input, cn, focusRing } from "@time-manger/ui";
import { Pencil, Plus, Tag, Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { CategoryBadge } from "../../components/CategoryBadge";
import { ConfirmDialog, Field, InlineError } from "../../components/common";
import { useCategories } from "../../data/categories";
import { apiErrorText } from "../../lib/apiError";
import { CATEGORY_TOKENS, categoryClass, type CategoryToken } from "../../lib/tokens-pending";

function ColorPicker({ value, onChange, name }: { value: CategoryToken | ""; onChange: (v: CategoryToken) => void; name: string }) {
  const { t } = useTranslation();
  return (
    <fieldset className="space-y-1">
      <legend className="text-sm font-medium">{t("categories.color")}</legend>
      <div className="flex flex-wrap gap-2">
        {CATEGORY_TOKENS.map((tok, i) => (
          <label key={tok} className="cursor-pointer">
            <input type="radio" name={name} value={tok} checked={value === tok} onChange={() => onChange(tok)} className="peer sr-only" />
            <span
              className={cn(
                "inline-flex h-9 min-w-16 items-center justify-center gap-1 rounded-md border-2 border-subtle px-2 text-sm font-semibold",
                categoryClass(tok),
                "peer-checked:border-ink peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-focus",
              )}
            >
              <Tag aria-hidden="true" className="size-3.5" />
              {t("categories.colorN", { n: i + 1 })}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function CategoriesSettings() {
  const { t } = useTranslation();
  const { categories, reload } = useCategories();
  const [name, setName] = useState("");
  const [color, setColor] = useState<CategoryToken | "">("");
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<CategoryOut | null>(null);
  const [deleting, setDeleting] = useState<CategoryOut | null>(null);

  async function create(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!name.trim()) return setError(t("categories.errName"));
    try {
      await api.categories.create({ name: name.trim(), ...(color ? { color_token: color } : {}) });
      setName("");
      setColor("");
      reload();
    } catch (ex) {
      setError(apiErrorText(t, ex));
    }
  }

  async function remove() {
    if (!deleting) return;
    try {
      await api.categories.remove(deleting.id);
      setDeleting(null);
      reload();
    } catch (ex) {
      setDeleting(null);
      setError(apiErrorText(t, ex));
    }
  }

  return (
    <Card className="space-y-4">
      <CardTitle className="flex items-center gap-2">
        <Tag aria-hidden="true" className="size-5" />
        {t("categories.title")}
      </CardTitle>
      <p className="text-sm">{t("categories.text")}</p>

      {categories.length === 0 ? <p className="text-sm text-ink-muted">{t("categories.none")}</p> : null}
      <ul className="space-y-2" aria-label={t("categories.title")}>
        {categories.map((c) => (
          <li key={c.id} className="flex flex-wrap items-center gap-2" data-testid="category-row">
            <CategoryBadge category={c} />
            <span className="ms-auto flex gap-1">
              <Button size="sm" variant="ghost" aria-label={`${t("common.edit")}: ${c.name}`} onClick={() => setEditing(c)}>
                <Pencil aria-hidden="true" className="size-4" />
                {t("common.edit")}
              </Button>
              <Button size="sm" variant="ghost" aria-label={`${t("common.delete")}: ${c.name}`} onClick={() => setDeleting(c)}>
                <Trash2 aria-hidden="true" className="size-4" />
                {t("common.delete")}
              </Button>
            </span>
          </li>
        ))}
      </ul>

      <form className="space-y-3 border-t border-subtle pt-3" noValidate onSubmit={(e) => void create(e)}>
        <h3 className="text-sm font-semibold">{t("categories.new")}</h3>
        <Field id="cat-name" label={t("categories.name")} hint={t("categories.colorHint")}>
          <Input id="cat-name" dir="auto" maxLength={64} value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <ColorPicker name="cat-new-color" value={color} onChange={setColor} />
        {error ? <InlineError>{error}</InlineError> : null}
        <Button type="submit">
          <Plus aria-hidden="true" className="size-4" />
          {t("categories.add")}
        </Button>
      </form>

      <EditDialog
        item={editing}
        onClose={() => setEditing(null)}
        onSaved={() => {
          setEditing(null);
          reload();
        }}
      />
      <ConfirmDialog
        open={deleting !== null}
        title={t("categories.deleteTitle")}
        description={deleting ? t("categories.deleteText", { name: deleting.name }) : ""}
        confirmLabel={t("common.delete")}
        onCancel={() => setDeleting(null)}
        onConfirm={remove}
      />
    </Card>
  );
}

function EditDialog({ item, onClose, onSaved }: { item: CategoryOut | null; onClose: () => void; onSaved: () => void }) {
  const { t } = useTranslation();
  return (
    <Dialog open={item !== null} onClose={onClose} title={t("categories.editTitle")}>
      {item ? <EditForm key={item.id} item={item} onClose={onClose} onSaved={onSaved} /> : null}
    </Dialog>
  );
}

function EditForm({ item, onClose, onSaved }: { item: CategoryOut; onClose: () => void; onSaved: () => void }) {
  const { t } = useTranslation();
  const [name, setName] = useState(item.name);
  const [color, setColor] = useState<CategoryToken>(item.color_token);
  const [error, setError] = useState<string | null>(null);
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return setError(t("categories.errName"));
    try {
      await api.categories.update(item.id, { name: name.trim(), color_token: color });
      onSaved();
    } catch (ex) {
      setError(apiErrorText(t, ex));
    }
  }
  return (
    <form className="space-y-3" noValidate onSubmit={(e) => void submit(e)}>
      <Field id="cat-edit-name" label={t("categories.name")}>
        <Input id="cat-edit-name" dir="auto" maxLength={64} value={name} onChange={(e) => setName(e.target.value)} />
      </Field>
      <ColorPicker name="cat-edit-color" value={color} onChange={setColor} />
      {error ? <InlineError>{error}</InlineError> : null}
      <div className={cn("flex flex-wrap justify-end gap-2 border-t border-subtle pt-4", focusRing && "")}>
        <Button variant="secondary" onClick={onClose}>
          {t("common.cancel")}
        </Button>
        <Button type="submit">{t("common.save")}</Button>
      </div>
    </form>
  );
}
