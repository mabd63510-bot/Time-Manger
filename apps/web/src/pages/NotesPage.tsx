import { Button, Card, CardTitle, CategoryChip, PageHeader } from "@time-manger/ui";
import { Plus } from "lucide-react";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { demoNotes } from "../demo/data";
import { useFormat } from "../i18n/useFormat";

export function NotesPage() {
  const { t } = useTranslation();
  const fmt = useFormat();
  const notes = useMemo(() => demoNotes(), []);
  return (
    <div className="space-y-4">
      <PageHeader
        description={t("notes.intro")}
        actions={
          <>
            <Button disabled aria-describedby="notes-hint">
              <Plus aria-hidden="true" className="size-4" />
              {t("notes.new")}
            </Button>
          </>
        }
      />
      <p id="notes-hint" className="text-sm">
        {t("common.availablePhase6")}
      </p>
      <ul className="grid gap-3 md:grid-cols-2">
        {notes.map((n) => (
          <li key={n.id}>
            <Card className="h-full">
              <CardTitle as="h2">
                <span dir="auto">{n.title}</span>
              </CardTitle>
              <p dir="auto" className="mt-2 text-sm">
                {n.body}
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                {n.tags.map((tag) => (
                  <CategoryChip key={tag} label={tag} />
                ))}
                <span className="ms-auto text-xs text-ink-muted">
                  {t("notes.updated")}: {fmt.dayTime(n.updatedAt)}
                </span>
              </div>
            </Card>
          </li>
        ))}
      </ul>
    </div>
  );
}
