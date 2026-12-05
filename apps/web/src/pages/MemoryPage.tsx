import { Button, Card, PageHeader } from "@time-manger/ui";
import { Download, Pencil, Trash } from "lucide-react";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { DemoBadge } from "../components/common";
import { demoMemory } from "../demo/data";
import { useFormat } from "../i18n/useFormat";

export function MemoryPage() {
  const { t } = useTranslation();
  const fmt = useFormat();
  const items = useMemo(() => demoMemory(), []);
  return (
    <div className="space-y-4">
      <PageHeader
        description={t("memory.intro")}
        actions={
          <>
            <DemoBadge />
            <Button variant="secondary" disabled aria-describedby="mem-hint">
              <Download aria-hidden="true" className="size-4" />
              {t("memory.export")}
            </Button>
          </>
        }
      />
      <p id="mem-hint" className="text-sm">
        {t("common.notAvailableYet")}
      </p>
      <ul className="space-y-3">
        {items.map((m) => (
          <li key={m.id}>
            <Card className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <p dir="auto" className="text-sm font-medium">
                  {m.text}
                </p>
                <p className="mt-1 text-xs text-ink-muted">
                  {t("memory.source")}: <span dir="auto">{m.source}</span> · {fmt.day(m.createdAt)}
                </p>
              </div>
              <div className="flex gap-2">
                <Button size="sm" variant="secondary" disabled aria-describedby="mem-hint">
                  <Pencil aria-hidden="true" className="size-4" />
                  {t("memory.edit")}
                </Button>
                <Button size="sm" variant="secondary" disabled aria-describedby="mem-hint">
                  <Trash aria-hidden="true" className="size-4" />
                  {t("memory.delete")}
                </Button>
              </div>
            </Card>
          </li>
        ))}
      </ul>
    </div>
  );
}
