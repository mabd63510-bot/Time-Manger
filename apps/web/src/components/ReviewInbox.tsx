import { api, type InboxOut } from "@time-manger/contracts";
import { Button, Card, CardTitle, cn } from "@time-manger/ui";
import { CalendarDays, CircleHelp, FileText, Link2, ListChecks, Sparkles, Unlink, type LucideIcon } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { notifyDataChanged } from "../data/events";
import { useResource } from "../data/useResource";
import { useFormat } from "../i18n/useFormat";
import { apiErrorText } from "../lib/apiError";
import { conflictsOf, type ConflictInfo } from "../lib/conflicts";
import { kindClass, untrustedBox } from "../lib/tokens-pending";
import { ConflictDialog } from "../pages/calendar/ScheduleDialogs";
import { useCategories } from "../data/categories";
import { CategoryBadge } from "./CategoryBadge";
import { CategoryPicker } from "./CategoryPicker";
import { InlineError } from "./common";

const kindIcons: Record<InboxOut["classification"], LucideIcon> = { task: ListChecks, event: CalendarDays, note: FileText, unclassified: CircleHelp };
/** Show a few at a time so a big import does not bury the rest of the page on a phone. */
const PAGE = 5;

/** The proposed date of an item: an event's start, a task's deadline (or deadline day). */
function whenOf(item: InboxOut): string | null {
  const p = item.proposed_payload;
  for (const k of ["start_at", "deadline_at", "deadline_date"]) if (typeof p[k] === "string" && p[k]) return p[k] as string;
  return null;
}

/** The quote the item was found in, if the backend kept one. */
function quoteOf(item: InboxOut): string | null {
  const q = item.evidence["quote"] ?? item.evidence["line"];
  return typeof q === "string" && q.trim() && q.trim() !== item.title.trim() ? q.trim() : null;
}

/**
 * Items an import proposed (tasks, events, notes) waiting for the user's choice.
 * Imports put them in the review list (the old AI Inbox screen was removed), so this card is
 * the only place they can be added or dismissed. Hidden when nothing waits.
 */
export function ReviewInbox() {
  const { t } = useTranslation();
  const fmt = useFormat();
  const list = useResource(() => api.inbox.list({ status: "pending_review" }), []);
  const [shown, setShown] = useState(PAGE);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [conflicts, setConflicts] = useState<{ item: InboxOut; list: ConflictInfo[] } | null>(null);

  const items = list.data?.items ?? [];

  async function run(item: InboxOut, action: () => Promise<unknown>, done: string) {
    setBusy(item.id);
    setError(null);
    setNotice(null);
    try {
      await action();
      setConflicts(null);
      setNotice(done);
      notifyDataChanged();
    } catch (e) {
      const c = conflictsOf(e);
      if (c) setConflicts({ item, list: c });
      else setError(apiErrorText(t, e));
    } finally {
      setBusy(null);
    }
  }

  const add = (item: InboxOut, allow = false) => run(item, () => api.inbox.approve(item.id, allow ? { allow_conflict: true } : {}), t("review.added", { title: item.title }));
  const saveNote = (item: InboxOut) =>
    run(
      item,
      async () => {
        await api.inbox.edit(item.id, { classification: "note" });
        await api.inbox.approve(item.id);
      },
      t("review.added", { title: item.title }),
    );
  const dismiss = (item: InboxOut) => run(item, () => api.inbox.reject(item.id), t("review.dismissed", { title: item.title }));

  // Nothing waiting and nothing to report: keep the page short.
  if (!error && !notice && items.length === 0) return null;

  return (
    <Card className="space-y-3" data-testid="review-inbox">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <CardTitle as="h2">{t("review.title")}</CardTitle>
        {items.length ? <span className="text-sm text-ink-muted">{t("review.count", { n: list.data?.total ?? items.length })}</span> : null}
      </div>
      {items.length ? <p className="text-sm">{t("review.intro")}</p> : null}
      <div aria-live="polite">{notice ? <p className="rounded-md border border-subtle bg-surface p-2 text-sm" data-testid="review-notice">{notice}</p> : null}</div>
      {error ? <InlineError>{error}</InlineError> : null}

      <ul className="space-y-2" aria-label={t("review.title")}>
        {items.slice(0, shown).map((it) => {
          const Icon = kindIcons[it.classification];
          const when = whenOf(it);
          const quote = quoteOf(it);
          const disabled = busy !== null;
          return (
            <li key={it.id} data-testid="review-item" data-kind={it.classification} className="space-y-2 rounded-md border border-subtle bg-surface p-3 text-sm">
              <div className="flex items-start justify-between gap-2">
                <p className="min-w-0 font-semibold break-words" dir="auto">
                  {it.title}
                </p>
                <span className={cn("inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold", kindClass(it.classification))}>
                  <Icon aria-hidden="true" className="size-3.5" />
                  {t(`inbox.kind.${it.classification}`)}
                </span>
              </div>
              {when ? (
                <p className="text-xs text-ink-muted">
                  {t("review.when")}: {/^\d{4}-\d{2}-\d{2}$/.test(when) ? fmt.day(`${when}T12:00:00`) : fmt.dayTime(when)}
                </p>
              ) : null}
              {it.classification === "task" && typeof it.proposed_payload?.["event_id"] === "string" ? (
                <SuggestedLink
                  eventId={it.proposed_payload["event_id"]}
                  occurrence={typeof it.proposed_payload["event_occurrence_start"] === "string" ? it.proposed_payload["event_occurrence_start"] : null}
                  disabled={disabled}
                  onUnlink={() => run(it, () => api.inbox.edit(it.id, { payload: { event_id: null, event_occurrence_start: null } }), t("link.unlinked", { title: it.title }))}
                />
              ) : null}
              {it.classification === "task" || it.classification === "event" ? (
                <SuggestedCategory
                  item={it}
                  disabled={disabled}
                  onPick={(name) =>
                    run(
                      it,
                      async () => {
                        await api.inbox.edit(it.id, { payload: { category: name } });
                        list.reload();
                      },
                      name ? t("categories.setTo", { name }) : t("categories.cleared"),
                    )
                  }
                />
              ) : null}
              {quote ? (
                <p dir="auto" className={cn("line-clamp-2 rounded-sm p-2 text-xs break-words", untrustedBox)}>
                  <span className="font-semibold">{t("inbox.untrusted")}: </span>
                  {quote}
                </p>
              ) : null}
              <div className="flex flex-wrap gap-2">
                {it.classification === "unclassified" ? (
                  <Button size="sm" disabled={disabled} onClick={() => void saveNote(it)}>
                    {t("review.saveNote")}
                  </Button>
                ) : (
                  <Button size="sm" disabled={disabled} onClick={() => void add(it)}>
                    {t("review.add")}
                  </Button>
                )}
                <Button size="sm" variant="secondary" disabled={disabled} onClick={() => void dismiss(it)}>
                  {t("review.dismiss")}
                </Button>
              </div>
            </li>
          );
        })}
      </ul>
      {items.length > shown ? (
        <Button variant="ghost" size="sm" onClick={() => setShown((n) => n + PAGE)}>
          {t("review.showMore", { n: Math.min(PAGE, items.length - shown) })}
        </Button>
      ) : null}

      <ConflictDialog conflicts={conflicts?.list ?? null} onCancel={() => setConflicts(null)} onAnyway={() => (conflicts ? add(conflicts.item, true) : undefined)} />
    </Card>
  );
}

/** ASTA's category guess for a suggestion (sparkle), with "Change" to pick another before adding it. */
function SuggestedCategory({ item, disabled, onPick }: { item: InboxOut; disabled: boolean; onPick: (name: string | null) => void }) {
  const { t } = useTranslation();
  const { categories } = useCategories();
  const [open, setOpen] = useState(false);
  const raw = item.proposed_payload?.["category"];
  const name = typeof raw === "string" ? raw : "";
  const key = name.normalize("NFC").toLocaleLowerCase();
  const cat = key ? categories.find((c) => c.name.normalize("NFC").toLocaleLowerCase() === key) : undefined;
  return (
    <div className="space-y-2" data-testid="suggested-category">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        {cat ? (
          <>
            <span className="inline-flex items-center gap-1 text-ink-muted">
              <Sparkles aria-hidden="true" className="size-3.5" />
              {t("categories.guess")}:
            </span>
            <CategoryBadge variant="solid" category={cat} />
          </>
        ) : (
          <span className="text-ink-muted">{t("categories.noGuess")}</span>
        )}
        <Button size="sm" variant="ghost" className="h-7 px-2" aria-expanded={open} disabled={disabled} onClick={() => setOpen((v) => !v)}>
          {t("categories.change")}
        </Button>
      </div>
      {open ? (
        <CategoryPicker
          allowNew={false}
          value={cat?.id ?? ""}
          onChange={(id) => {
            setOpen(false);
            onPick(categories.find((c) => c.id === id)?.name ?? null);
          }}
        />
      ) : null}
    </div>
  );
}

/** The event ASTA linked a suggested task to (the deadline and reminder follow it on approval); can be unlinked. */
function SuggestedLink({ eventId, occurrence, disabled, onUnlink }: { eventId: string; occurrence: string | null; disabled: boolean; onUnlink: () => void }) {
  const { t } = useTranslation();
  const fmt = useFormat();
  const ev = useResource(() => api.events.get(eventId), [eventId]);
  if (!ev.data) return null;
  const start = occurrence ?? ev.data.start_at;
  return (
    <div data-testid="suggested-link" className="flex flex-wrap items-center gap-2 rounded-md border border-accent bg-accent-soft px-2 py-1.5 text-xs">
      <Link2 aria-hidden="true" className="size-3.5 shrink-0 text-accent" />
      <span className="min-w-0 flex-1">
        <span className="sr-only">{t("link.suggested")}: </span>
        <span dir="auto" className="font-semibold">
          {t("link.linkedTo", { title: ev.data.title })}
        </span>{" "}
        · <bdi>{fmt.dayTime(start)}</bdi>
      </span>
      <Button size="sm" variant="ghost" className="h-7 px-2" disabled={disabled} onClick={onUnlink}>
        <Unlink aria-hidden="true" className="size-3.5" />
        {t("link.unlink")}
      </Button>
    </div>
  );
}
