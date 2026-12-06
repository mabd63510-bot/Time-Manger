import { Card, CardTitle } from "@time-manger/ui";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

export function DataTable({ caption, head, rows }: { caption: string; head: string[]; rows: string[][] }) {
  return (
    <div className="max-h-72 overflow-auto">
      <table className="w-full text-start text-sm">
        <caption className="mb-1 text-start text-sm font-semibold">{caption}</caption>
        <thead>
          <tr className="border-b border-subtle">
            {head.map((h) => (
              <th key={h} scope="col" className="p-2 text-start font-semibold">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r[0]} className="border-b border-subtle last:border-0">
              {r.map((c, i) =>
                i === 0 ? (
                  <th key={c} scope="row" className="p-2 text-start font-medium">
                    {c}
                  </th>
                ) : (
                  <td key={i} className="p-2">
                    {c}
                  </td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** A chart with a text summary for screen readers, a legend, and a "Show data table" fallback. */
export function ChartCard({
  title,
  summary,
  table,
  children,
  legend,
}: {
  title: string;
  summary: string;
  table: ReactNode;
  children: ReactNode;
  legend?: ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <Card className="space-y-3">
      <CardTitle>{title}</CardTitle>
      <figure className="space-y-2">
        <div role="img" aria-label={`${title}. ${summary}`}>
          {children}
        </div>
        {legend ? <figcaption className="flex flex-wrap gap-x-4 gap-y-1 text-xs">{legend}</figcaption> : null}
      </figure>
      <details>
        <summary className="cursor-pointer text-sm font-medium">{t("analytics.showTable")}</summary>
        <div className="mt-2">{table}</div>
      </details>
    </Card>
  );
}

export function Swatch({ cls, label }: { cls: string; label: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <span aria-hidden="true" className={`size-3 rounded-sm ${cls}`} />
      {label}
    </span>
  );
}
