import { api, type CategoryOut } from "@time-manger/contracts";
import { Button, Card, CardTitle, Dialog, Input, Select, cn, focusRing } from "@time-manger/ui";
import { ArrowDown, ArrowUp, ListChecks, Pencil, Plus, Search, Tag, Trash2 } from "lucide-react";
import { useMemo, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { CategoryBadge } from "../../components/CategoryBadge";
import { ColorChoices, IconChoices } from "../../components/CategoryPicker";
import { ConfirmDialog, Field, InlineError } from "../../components/common";
import { useCategories } from "../../data/categories";
import { apiErrorText } from "../../lib/apiError";
import type { CategoryToken } from "../../lib/tokens-pending";

export function CategoriesSettings() {
  const { t } = useTranslation();
  const { categories, reload } = useCategories();
  const [name, setName] = useState("");
  const [color, setColor] = useState<CategoryToken | "">("");
  const [icon, setIcon] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<CategoryOut | null>(null);
  const [deleting, setDeleting] = useState<CategoryOut | null>(null);
  const [query, setQuery] = useState("");
  const [selecting, setSelecting] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [askMany, setAskMany] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  // A find box once the list gets long (it can hold dozens of categories).
  const LONG = 8;
  const shown = useMemo(() => {
    const q = query.trim().normalize("NFC").toLocaleLowerCase();
    return q ? categories.filter((c) => c.name.normalize("NFC").toLocaleLowerCase().includes(q)) : categories;
  }, [categories, query]);
  const pickedIds = categories.filter((c) => picked.has(c.id)).map((c) => c.id);
  const toggle = (id: string) =>
    setPicked((p) => {
      const n = new Set(p);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  async function create(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!name.trim()) return setError(t("categories.errName"));
    try {
      await api.categories.create({ name: name.trim(), ...(color ? { color_token: color } : {}), ...(icon ? { icon } : {}) });
      setName("");
      setColor("");
      setIcon("");
      reload();
    } catch (ex) {
      setError(apiErrorText(t, ex));
    }
  }

  async function remove(moveTo: string) {
    if (!deleting) return;
    try {
      await api.categories.remove(deleting.id, moveTo || null);
      const to = categories.find((c) => c.id === moveTo);
      setNotice(to ? t("categories.deletedMoved", { name: deleting.name, to: to.name }) : null);
      setDeleting(null);
      reload();
    } catch (ex) {
      setDeleting(null);
      setError(apiErrorText(t, ex));
    }
  }

  /** Move a category one place up or down; the order is the order in pickers and filters. */
  async function move(id: string, by: -1 | 1) {
    const ids = categories.map((c) => c.id);
    const i = ids.indexOf(id);
    const j = i + by;
    if (i < 0 || j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j]!, ids[i]!];
    try {
      await api.categories.reorder(ids);
      reload();
    } catch (ex) {
      setError(apiErrorText(t, ex));
    }
  }
  const canReorder = !selecting && !query.trim() && categories.length > 1;

  async function removeMany() {
    let done = 0;
    try {
      for (const id of pickedIds) {
        await api.categories.remove(id);
        done += 1;
      }
      setNotice(t("categories.deletedMany", { count: done }));
    } catch (ex) {
      setError(apiErrorText(t, ex));
    } finally {
      setAskMany(false);
      setPicked(new Set());
      setSelecting(false);
      reload();
    }
  }

  return (
    <Card className="space-y-4" data-testid="categories-settings">
      <CardTitle className="flex items-center gap-2">
        <Tag aria-hidden="true" className="size-5" />
        {t("categories.title")}
      </CardTitle>
      <p className="text-sm">{t("categories.text")}</p>

      {categories.length === 0 ? <p className="text-sm text-ink-muted">{t("categories.none")}</p> : null}
      {categories.length > 1 ? (
        <div className="flex flex-wrap items-center gap-2">
          {categories.length > LONG ? (
            <div className="relative min-w-[12rem] flex-1">
              <Search aria-hidden="true" className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-ink-muted" />
              <Input type="search" dir="auto" aria-label={t("categories.find")} placeholder={t("categories.find")} className="ps-9" value={query} onChange={(e) => setQuery(e.target.value)} />
            </div>
          ) : null}
          <Button
            size="sm"
            variant="secondary"
            aria-pressed={selecting}
            onClick={() => {
              setSelecting((v) => !v);
              setPicked(new Set());
            }}
          >
            <ListChecks aria-hidden="true" className="size-4" />
            {selecting ? t("categories.selectDone") : t("categories.select")}
          </Button>
        </div>
      ) : null}
      {selecting ? (
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="ghost" onClick={() => setPicked(new Set(shown.map((c) => c.id)))}>
            {t("categories.selectAll")}
          </Button>
          <Button size="sm" variant="primary" disabled={pickedIds.length === 0} onClick={() => setAskMany(true)}>
            <Trash2 aria-hidden="true" className="size-4" />
            {t("categories.deleteSelected", { count: pickedIds.length })}
          </Button>
        </div>
      ) : null}
      <div aria-live="polite">{notice ? <p className="text-sm">{notice}</p> : null}</div>
      {categories.length > 0 && shown.length === 0 ? <p className="text-sm text-ink-muted">{t("categories.findNone")}</p> : null}
      {canReorder ? <p className="text-xs text-ink-muted">{t("categories.orderHint")}</p> : null}
      <ul className={cn("grid gap-2", categories.length > LONG && "max-h-[28rem] overflow-y-auto overscroll-contain pe-1 md:grid-cols-2")} aria-label={t("categories.title")}>
        {shown.map((c, i) => (
          <li key={c.id} className="flex flex-wrap items-center gap-2" data-testid="category-row">
            {selecting ? (
              <input type="checkbox" className="size-4 shrink-0 accent-accent" aria-label={t("categories.pick", { name: c.name })} checked={picked.has(c.id)} onChange={() => toggle(c.id)} />
            ) : null}
            <span className="min-w-0 flex-1">
              <CategoryBadge variant="solid" category={c} />
            </span>
            <span className="flex shrink-0 gap-1">
              {canReorder ? (
                <>
                  <Button size="sm" variant="ghost" className="px-2" aria-label={t("categories.moveUp", { name: c.name })} title={t("categories.moveUp", { name: c.name })} disabled={i === 0} onClick={() => void move(c.id, -1)}>
                    <ArrowUp aria-hidden="true" className="size-4" />
                  </Button>
                  <Button size="sm" variant="ghost" className="px-2" aria-label={t("categories.moveDown", { name: c.name })} title={t("categories.moveDown", { name: c.name })} disabled={i === shown.length - 1} onClick={() => void move(c.id, 1)}>
                    <ArrowDown aria-hidden="true" className="size-4" />
                  </Button>
                </>
              ) : null}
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
        <ColorChoices value={color} onChange={(v) => setColor(v as CategoryToken)} hint={false} />
        <IconChoices value={icon} onChange={setIcon} />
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
      <DeleteDialog item={deleting} others={categories.filter((c) => c.id !== deleting?.id)} onCancel={() => setDeleting(null)} onConfirm={(to) => void remove(to)} />
      <ConfirmDialog
        open={askMany}
        title={pickedIds.length === 1 ? t("categories.deleteTitle") : t("categories.deleteManyTitle", { count: pickedIds.length })}
        description={t("categories.deleteManyText")}
        confirmLabel={t("common.delete")}
        onCancel={() => setAskMany(false)}
        onConfirm={removeMany}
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
  const [icon, setIcon] = useState(item.icon ?? "tag");
  const [error, setError] = useState<string | null>(null);
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return setError(t("categories.errName"));
    try {
      await api.categories.update(item.id, { name: name.trim(), color_token: color, icon });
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
      <ColorChoices value={color} onChange={(v) => setColor(v as CategoryToken)} hint={false} />
      <IconChoices value={icon} onChange={setIcon} />
      <div className="flex items-center gap-2 text-sm">
        <span className="text-ink-muted">{t("categories.preview")}:</span>
        <CategoryBadge variant="solid" category={{ ...item, name: name.trim() || item.name, color_token: color, icon }} />
        <CategoryBadge category={{ ...item, name: name.trim() || item.name, color_token: color, icon }} />
      </div>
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

/** Delete asks what happens to the category's tasks and events: move them to another category, or leave them grey. */
function DeleteDialog({ item, others, onCancel, onConfirm }: { item: CategoryOut | null; others: CategoryOut[]; onCancel: () => void; onConfirm: (moveTo: string) => void }) {
  const { t } = useTranslation();
  return (
    <Dialog open={item !== null} onClose={onCancel} title={t("categories.deleteTitle")}>
      {item ? <DeleteForm key={item.id} item={item} others={others} onCancel={onCancel} onConfirm={onConfirm} /> : null}
    </Dialog>
  );
}

function DeleteForm({ item, others, onCancel, onConfirm }: { item: CategoryOut; others: CategoryOut[]; onCancel: () => void; onConfirm: (moveTo: string) => void }) {
  const { t } = useTranslation();
  const [mode, setMode] = useState<"leave" | "move">("leave");
  const [target, setTarget] = useState(others[0]?.id ?? "");
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        onConfirm(mode === "move" ? target : "");
      }}
    >
      <p className="text-sm">{t("categories.deleteText", { name: item.name })}</p>
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">{t("categories.deleteWhat")}</legend>
        <label className="flex items-center gap-2 text-sm">
          <input type="radio" name="cat-delete-mode" className="size-4 accent-accent" checked={mode === "leave"} onChange={() => setMode("leave")} />
          {t("categories.deleteLeave")}
        </label>
        {others.length > 0 ? (
          <label className="flex items-center gap-2 text-sm">
            <input type="radio" name="cat-delete-mode" className="size-4 accent-accent" checked={mode === "move"} onChange={() => setMode("move")} />
            {t("categories.deleteMove")}
          </label>
        ) : null}
      </fieldset>
      {mode === "move" ? (
        <Field id="cat-move-to" label={t("categories.moveTarget")}>
          <Select id="cat-move-to" value={target} onChange={(e) => setTarget(e.target.value)}>
            {others.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
        </Field>
      ) : null}
      <div className="flex flex-wrap justify-end gap-2 border-t border-subtle pt-4">
        <Button variant="secondary" onClick={onCancel}>
          {t("common.cancel")}
        </Button>
        <Button type="submit" variant="primary">
          {t("common.delete")}
        </Button>
      </div>
    </form>
  );
}
