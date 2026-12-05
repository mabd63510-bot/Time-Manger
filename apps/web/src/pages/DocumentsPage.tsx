import { Badge, Card, PageHeader } from "@time-manger/ui";
import {
  CircleCheck,
  CircleDashed,
  CircleDot,
  File,
  FileSpreadsheet,
  FileText,
  Image,
  Presentation,
  ScanText,
  type LucideIcon,
} from "lucide-react";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { DemoBadge } from "../components/common";
import { demoDocuments, type DocProcessing, type DocType } from "../demo/data";
import { useFormat } from "../i18n/useFormat";

const typeIcons: Record<DocType, LucideIcon> = {
  pdf: FileText,
  docx: FileText,
  xlsx: FileSpreadsheet,
  pptx: Presentation,
  image: Image,
  text: File,
};

const processing: Record<DocProcessing, { tone: "completed" | "in_progress" | "pending" | "missed"; icon: LucideIcon }> = {
  processed: { tone: "completed", icon: CircleCheck },
  processing: { tone: "in_progress", icon: CircleDot },
  queued: { tone: "pending", icon: CircleDashed },
  needs_ocr: { tone: "missed", icon: ScanText },
};

export function DocumentsPage() {
  const { t } = useTranslation();
  const fmt = useFormat();
  const docs = useMemo(() => demoDocuments(), []);
  return (
    <div className="space-y-4">
      <PageHeader description={t("documents.intro")} actions={<DemoBadge />} />
      <Card className="overflow-x-auto p-0">
        <table className="w-full min-w-[34rem] text-start text-sm">
          <caption className="sr-only">{t("nav.documents")}</caption>
          <thead>
            <tr className="border-b border-subtle">
              <th scope="col" className="p-3 text-start font-semibold">{t("documents.name")}</th>
              <th scope="col" className="p-3 text-start font-semibold">{t("documents.type")}</th>
              <th scope="col" className="p-3 text-start font-semibold">{t("documents.size")}</th>
              <th scope="col" className="p-3 text-start font-semibold">{t("documents.added")}</th>
              <th scope="col" className="p-3 text-start font-semibold">{t("documents.processing")}</th>
            </tr>
          </thead>
          <tbody>
            {docs.map((d) => {
              const Icon = typeIcons[d.type];
              const p = processing[d.processing];
              const PIcon = p.icon;
              return (
                <tr key={d.id} className="border-b border-subtle last:border-0">
                  <th scope="row" className="p-3 text-start font-medium">
                    <span className="flex items-center gap-2">
                      <Icon aria-hidden="true" className="size-5 shrink-0" />
                      <span dir="auto">{d.name}</span>
                    </span>
                  </th>
                  <td className="p-3 uppercase">{d.type}</td>
                  <td className="p-3">{t("documents.kb", { n: fmt.num(d.sizeKb) })}</td>
                  <td className="p-3">{fmt.day(d.addedAt)}</td>
                  <td className="p-3">
                    <Badge tone={p.tone} icon={<PIcon className="size-3.5" />}>
                      {t(`documents.state.${d.processing}`)}
                    </Badge>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Card>
      <p className="text-sm">{t("documents.note")}</p>
    </div>
  );
}
