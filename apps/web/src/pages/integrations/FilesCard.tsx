import { Card, CardTitle } from "@time-manger/ui";
import { FileAudio, FileText } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";

export function FilesCard({ audioReady }: { audioReady: boolean | null }) {
  const { t } = useTranslation();
  return (
    <Card className="space-y-3">
      <CardTitle className="flex items-center gap-2">
        <FileText aria-hidden="true" className="size-5" />
        {t("integrations.files.title")}
      </CardTitle>
      <p className="text-sm">{t("integrations.files.text")}</p>
      <ul className="space-y-2 text-sm">
        <li>{t("integrations.files.whatsapp")}</li>
        <li>{t("integrations.files.telegram")}</li>
        <li className="flex items-start gap-2">
          <FileAudio aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          <span>
            {t("integrations.files.audio")}
            {audioReady === false ? <strong className="block">{t("integrations.statusNote.audio_off")}</strong> : null}
          </span>
        </li>
      </ul>
      <Link to="/documents" className="inline-block text-sm font-medium text-accent underline">
        {t("integrations.files.open")}
      </Link>
    </Card>
  );
}
