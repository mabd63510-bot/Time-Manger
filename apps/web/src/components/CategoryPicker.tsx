import { api, type CategoryOut } from "@time-manger/contracts";
import { Button, Input, cn } from "@time-manger/ui";
import { Check, Plus } from "lucide-react";
import { useId, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { useCategories } from "../data/categories";
import { errorMessage } from "../data/useResource";
import { CATEGORY_ICON_NAMES, categoryRingClass, categorySolidClass } from "../lib/categoryStyle";
import { CategoryIcon } from "./CategoryIcon";
import { CATEGORY_TOKENS, categoryClass } from "../lib/tokens-pending";
import { InlineError } from "./common";

/**
 * Pick a category with colored chips (color + icon + name), "Tinted blocks" style
 * (docs/design/category-colors/picking). "No category" is grey with a dashed line. "+ New category"
 * adds one inline (name, color, icon) and picks it.
 */
export function CategoryPicker({
  value,
  onChange,
  label,
  allowNew = true,
  className,
}: {
  /** The chosen category id, or "" for none. */
  value: string;
  onChange: (id: string) => void;
  label?: string;
  allowNew?: boolean;
  className?: string;
}) {
  const { t } = useTranslation();
  const { categories, reload } = useCategories();
  const labelId = useId();
  const [adding, setAdding] = useState(false);

  // Arrow keys move between chips (one radio group, one tab stop).
  function onKey(e: React.KeyboardEvent<HTMLDivElement>) {
    const keys = ["ArrowRight", "ArrowLeft", "ArrowDown", "ArrowUp"];
    if (!keys.includes(e.key)) return;
    const radios = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('[role="radio"]'));
    const i = radios.indexOf(document.activeElement as HTMLButtonElement);
    if (i < 0) return;
    e.preventDefault();
    const rtl = getComputedStyle(e.currentTarget).direction === "rtl";
    const forward = e.key === "ArrowDown" || e.key === (rtl ? "ArrowLeft" : "ArrowRight");
    const next = radios[(i + (forward ? 1 : radios.length - 1)) % radios.length]!;
    next.focus();
    next.click();
  }

  return (
    <div className={cn("space-y-2", className)}>
      <p id={labelId} className="text-sm font-medium">
        {label ?? t("tasks.category")}
      </p>
      <div role="radiogroup" aria-labelledby={labelId} className="flex max-h-44 flex-wrap gap-1.5 overflow-y-auto p-0.5" onKeyDown={onKey}>
        <Chip selected={value === ""} onSelect={() => onChange("")} name={t("categories.noneOption")} />
        {categories.map((c) => (
          <Chip key={c.id} category={c} selected={value === c.id} onSelect={() => onChange(c.id)} name={c.name} />
        ))}
        {allowNew && !adding ? (
          <button
            type="button"
            className="inline-flex h-8 items-center gap-1 rounded-full border border-dashed border-accent px-3 text-sm font-medium text-accent hover:bg-accent-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
            onClick={() => setAdding(true)}
          >
            <Plus aria-hidden="true" className="size-4" />
            {t("categories.addNew")}
          </button>
        ) : null}
      </div>
      {adding ? (
        <NewCategory
          onCancel={() => setAdding(false)}
          onAdded={(c) => {
            reload();
            setAdding(false);
            onChange(c.id);
          }}
        />
      ) : null}
    </div>
  );
}

function Chip({ category, selected, onSelect, name }: { category?: CategoryOut; selected: boolean; onSelect: () => void; name: string }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      tabIndex={selected ? 0 : -1}
      data-color={category?.color_token ?? "none"}
      onClick={onSelect}
      className={cn(
        "inline-flex h-8 max-w-full items-center gap-1 rounded-full px-3 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus",
        selected
          ? cn(categorySolidClass(category?.color_token), "ring-2 ring-offset-1", categoryRingClass(category?.color_token))
          : category
            ? cn("border border-subtle", categoryClass(category.color_token))
            : "border border-dashed border-strong bg-surface text-ink-muted",
      )}
    >
      {selected ? <Check aria-hidden="true" className="size-3.5 shrink-0" /> : <CategoryIcon name={category?.icon} className="size-3.5 shrink-0" />}
      <span dir="auto" className="truncate">
        {name}
      </span>
    </button>
  );
}

/** Inline "new category": name, one of 8 colors and an icon, then "Add and pick". */
function NewCategory({ onCancel, onAdded }: { onCancel: () => void; onAdded: (c: CategoryOut) => void }) {
  const { t } = useTranslation();
  const { categories } = useCategories();
  const [name, setName] = useState("");
  const [color, setColor] = useState<string>("");
  const [icon, setIcon] = useState<string>("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const nameId = useId();

  async function add(e?: FormEvent) {
    e?.preventDefault();
    e?.stopPropagation();
    if (!name.trim()) {
      setError(t("categories.errName"));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const c = await api.categories.create({ name: name.trim(), ...(color ? { color_token: color as never } : {}), ...(icon ? { icon } : {}) });
      onAdded(c);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  // Not a <form>: this sits inside the task/event form, and nested forms are not allowed.
  return (
    <div data-testid="new-category" className="space-y-3 rounded-md border border-subtle bg-canvas p-3">
      <div className="space-y-1">
        <label htmlFor={nameId} className="text-sm font-medium">
          {t("categories.name")}
        </label>
        <Input
          id={nameId}
          dir="auto"
          maxLength={64}
          value={name}
          autoFocus
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") void add(e as unknown as FormEvent);
          }}
        />
      </div>
      <ColorChoices value={color} onChange={setColor} hint={categories.length > 0} />
      <IconChoices value={icon} onChange={setIcon} />
      {error ? <InlineError>{error}</InlineError> : null}
      <div className="flex gap-2">
        <Button size="sm" disabled={busy} onClick={() => void add()}>
          {t("categories.addPick")}
        </Button>
        <Button size="sm" variant="ghost" onClick={onCancel}>
          {t("categories.cancelNew")}
        </Button>
      </div>
    </div>
  );
}

/** The 8 category colors as swatches (radio group). "" = automatic (next unused). */
export function ColorChoices({ value, onChange, hint = true }: { value: string; onChange: (token: string) => void; hint?: boolean }) {
  const { t } = useTranslation();
  const id = useId();
  return (
    <fieldset className="space-y-1">
      <legend id={id} className="text-sm font-medium">
        {t("categories.color")}
      </legend>
      <div className="flex flex-wrap gap-2">
        {CATEGORY_TOKENS.map((tok, i) => (
          <label key={tok} className="relative cursor-pointer" title={t("categories.colorN", { n: i + 1 })}>
            <input type="radio" name={id} value={tok} checked={value === tok} onChange={() => onChange(tok)} className="peer sr-only" aria-label={t("categories.colorN", { n: i + 1 })} />
            <span
              className={cn(
                "grid size-8 place-items-center rounded-full peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-focus",
                categorySolidClass(tok),
                value === tok && cn("ring-2 ring-offset-2", categoryRingClass(tok)),
              )}
            >
              {value === tok ? <Check aria-hidden="true" className="size-4" /> : null}
            </span>
          </label>
        ))}
      </div>
      {hint ? <p className="text-xs text-ink-muted">{t("categories.colorHint")}</p> : null}
    </fieldset>
  );
}

/** Icon choice (radio group); "" = guessed from the name. */
export function IconChoices({ value, onChange }: { value: string; onChange: (icon: string) => void }) {
  const { t } = useTranslation();
  const id = useId();
  return (
    <fieldset className="space-y-1">
      <legend className="text-sm font-medium">{t("categories.icon")}</legend>
      <div className="flex flex-wrap gap-1.5">
        {CATEGORY_ICON_NAMES.map((name) => {
          const label = t(`categories.iconName.${name}`);
          return (
            <label key={name} className="cursor-pointer" title={label}>
              <input type="radio" name={id} value={name} checked={value === name} onChange={() => onChange(name)} className="peer sr-only" aria-label={label} />
              <span
                className={cn(
                  "grid size-8 place-items-center rounded-md border border-subtle bg-surface text-ink peer-checked:border-accent peer-checked:bg-accent-soft peer-checked:text-accent peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-focus",
                )}
              >
                <CategoryIcon name={name} className="size-4" />
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
