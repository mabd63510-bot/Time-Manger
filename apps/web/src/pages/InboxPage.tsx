import { Badge, Button, Card, CardTitle, PageHeader } from "@time-manger/ui";
import { Ban, Bell, BookOpen, CalendarDays, FileText, GraduationCap, Info, ListChecks, type LucideIcon } from "lucide-react";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { DemoBadge } from "../components/common";
import { demoInbox, type InboxKind } from "../demo/data";
import { useFormat } from "../i18n/useFormat";

const kindIcons: Record<InboxKind, LucideIcon> = {
  task: ListChecks,
  assignment: GraduationCap,
  event: CalendarDays,
  reminder: Bell,
  note: FileText,
  knowledge: BookOpen,
  irrelevant: Ban,
};

export function InboxPage() {
  const { t } = useTranslation();
  const fmt = useFormat();
  const items = useMemo(() => demoInbox(), []);

  return (
    <div className="space-y-4">
      <PageHeader description={t("inbox.intro")} actions={<DemoBadge />} />
      <div role="note" className="flex items-start gap-2 rounded-lg border border-strong bg-surface p-3 text-sm text-ink">
        <Info aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
        <p>{t("inbox.banner")}</p>
      </div>
      <ul className="space-y-3" aria-label={t("nav.inbox")}>
        {items.map((it) => {
          const Icon = kindIcons[it.kind];
          return (
            <li key={it.id}>
              <Card>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <CardTitle as="h2">
                    <span dir="auto">{it.title}</span>
                  </CardTitle>
                  <Badge icon={<Icon className="size-3.5" />}>{t(`inbox.kind.${it.kind}`)}</Badge>
                </div>
                <p className="mt-1 text-xs text-ink-muted">
                  {t("inbox.source")}: <span dir="auto">{it.source}</span> · {t("inbox.imported")}: {fmt.dayTime(it.importedAt)}
                </p>
                <blockquote dir="auto" className="mt-3 border-s-4 border-strong ps-3 text-sm text-ink">
                  <span className="sr-only">{t("inbox.evidence")}: </span>
                  {it.evidence}
                </blockquote>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button size="sm" disabled>
                    {t("inbox.approve")}
                  </Button>
                  <Button size="sm" variant="secondary" disabled>
                    {t("inbox.edit")}
                  </Button>
                  <Button size="sm" variant="secondary" disabled>
                    {t("inbox.reject")}
                  </Button>
                </div>
              </Card>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
