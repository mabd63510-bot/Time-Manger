import { api, type BackupOut, type DeleteAllOut } from "@time-manger/contracts";
import { Badge, Button, Card, CardTitle, Input } from "@time-manger/ui";
import { DatabaseBackup, Download, HardDriveDownload, History, Trash2, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ConfirmDialog, ErrorState, Field, InlineError } from "../../components/common";
import { useCategories } from "../../data/categories";
import { notifyDataChanged } from "../../data/events";
import { usePrefs } from "../../data/prefs";
import { useResource } from "../../data/useResource";
import { useFormat } from "../../i18n/useFormat";
import { apiErrorText } from "../../lib/apiError";
import { downloadBlob, exportFilename } from "../../lib/download";
import { formatBytes } from "../../lib/format";
import { DELETE_ALL_PHRASE } from "../../lib/phrases";

export function DataSettings() {
  const { t, i18n } = useTranslation();
  const fmt = useFormat();
  const prefs = usePrefs();
  const categories = useCategories();
  const backups = useResource(() => api.data.backups(), []);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [restoring, setRestoring] = useState<BackupOut | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [phrase, setPhrase] = useState("");
  const [deleteBackups, setDeleteBackups] = useState(true);
  const [deleted, setDeleted] = useState<DeleteAllOut | null>(null);

  async function run(label: string, fn: () => Promise<void>) {
    setBusy(label);
    setError(null);
    setNotice(null);
    try {
      await fn();
    } catch (e) {
      setError(apiErrorText(t, e));
    } finally {
      setBusy(null);
    }
  }

  const exportZip = () =>
    run("export", async () => {
      const blob = await api.data.exportZip();
      await downloadBlob(blob, exportFilename("export", "zip"));
      setNotice(t("data.exported", { size: formatBytes(blob.size, i18n.language) }));
    });

  const createBackup = () =>
    run("backup", async () => {
      const b = await api.data.createBackup();
      setNotice(t("data.backupCreated", { name: b.name }));
      backups.reload();
    });

  async function restore() {
    if (!restoring) return;
    const target = restoring;
    setRestoring(null);
    await run("restore", async () => {
      const r = await api.data.restore({ backup_name: target.name, confirm: true });
      setNotice(t("data.restored", { name: r.restored, safety: r.safety_backup }));
      backups.reload();
      prefs.reload();
      categories.reload();
      notifyDataChanged();
    });
  }

  async function deleteAll() {
    if (phrase !== DELETE_ALL_PHRASE) return;
    setDeleteOpen(false);
    setPhrase("");
    await run("delete", async () => {
      const out = await api.data.deleteAll({ confirm_phrase: DELETE_ALL_PHRASE, delete_backups: deleteBackups });
      setDeleted(out);
      backups.reload();
      prefs.reload();
      categories.reload();
      notifyDataChanged();
    });
  }

  return (
    <div className="space-y-4">
      <div aria-live="polite">{notice ? <p className="rounded-md border border-subtle bg-surface p-2 text-sm" data-testid="data-notice">{notice}</p> : null}</div>
      {error ? <InlineError>{error}</InlineError> : null}

      <Card className="space-y-3">
        <CardTitle className="flex items-center gap-2">
          <HardDriveDownload aria-hidden="true" className="size-5" />
          {t("data.exportTitle")}
        </CardTitle>
        <p className="text-sm">{t("data.exportText")}</p>
        <div>
          <Button onClick={() => void exportZip()} disabled={busy !== null}>
            <Download aria-hidden="true" className="size-4" />
            {busy === "export" ? t("data.exporting") : t("data.exportButton")}
          </Button>
        </div>
      </Card>

      <Card className="space-y-3">
        <CardTitle className="flex items-center gap-2">
          <DatabaseBackup aria-hidden="true" className="size-5" />
          {t("data.backupsTitle")}
        </CardTitle>
        <p className="text-sm">{t("data.backupsText")}</p>
        <div>
          <Button variant="secondary" onClick={() => void createBackup()} disabled={busy !== null}>
            {busy === "backup" ? t("data.creating") : t("data.createBackup")}
          </Button>
        </div>
        {backups.error ? <ErrorState error={backups.error} onRetry={backups.reload} /> : null}
        {backups.data && backups.data.items.length === 0 ? <p className="text-sm text-ink-muted">{t("data.noBackups")}</p> : null}
        <ul className="space-y-2" aria-label={t("data.backupsTitle")}>
          {(backups.data?.items ?? []).map((b) => (
            <li key={b.name} data-testid="backup-row" className="flex flex-wrap items-center gap-2 rounded-md border border-subtle bg-canvas p-3 text-sm">
              <History aria-hidden="true" className="size-4 shrink-0" />
              <span className="min-w-0 break-all" dir="ltr">
                {b.name}
              </span>
              <Badge>{b.kind === "pre-restore" ? t("data.kindSafety") : t("data.kindBackup")}</Badge>
              <span className="text-ink-muted">
                {fmt.dayTime(b.created_at)} · {formatBytes(b.size_bytes, i18n.language)} · {t("data.schema", { v: b.schema_version })}
              </span>
              <Button size="sm" variant="secondary" className="ms-auto" disabled={busy !== null} aria-label={`${t("data.restore")}: ${b.name}`} onClick={() => setRestoring(b)}>
                {t("data.restore")}
              </Button>
            </li>
          ))}
        </ul>
      </Card>

      <Card className="space-y-3 border-status-missed">
        <CardTitle className="flex items-center gap-2 text-status-missed">
          <TriangleAlert aria-hidden="true" className="size-5" />
          {t("data.deleteTitle")}
        </CardTitle>
        <p className="text-sm">{t("data.deleteText")}</p>
        {deleted ? (
          <div role="status" className="space-y-1 rounded-md border border-subtle bg-canvas p-3 text-sm" data-testid="delete-result">
            <p className="font-semibold">{t("data.deleteDone")}</p>
            <p>{t("data.deleteBackupsResult", { deleted: deleted.backups_deleted, kept: deleted.backups_kept })}</p>
            <p className={deleted.compaction === "incomplete" ? "font-medium text-status-pending" : ""}>
              {deleted.compaction === "incomplete" ? (
                <TriangleAlert aria-hidden="true" className="me-1 inline size-4 align-text-bottom" />
              ) : null}
              {t(`data.compaction.${deleted.compaction}`)}
            </p>
          </div>
        ) : null}
        <div>
          <Button variant="secondary" onClick={() => setDeleteOpen(true)} disabled={busy !== null}>
            <Trash2 aria-hidden="true" className="size-4" />
            {t("data.deleteButton")}
          </Button>
        </div>
      </Card>

      <ConfirmDialog
        open={restoring !== null}
        title={t("data.restoreTitle")}
        description={restoring ? t("data.restoreText", { name: restoring.name }) : ""}
        confirmLabel={t("data.restore")}
        onCancel={() => setRestoring(null)}
        onConfirm={restore}
      />
      <ConfirmDialog
        open={deleteOpen}
        title={t("data.deleteDialogTitle")}
        description={t("data.deleteDialogText")}
        confirmLabel={t("data.deleteConfirm")}
        confirmDisabled={phrase !== DELETE_ALL_PHRASE}
        onCancel={() => {
          setDeleteOpen(false);
          setPhrase("");
        }}
        onConfirm={deleteAll}
      >
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">{t("data.backupsChoice")}</legend>
          <label className="flex items-start gap-2 text-sm">
            <input type="radio" name="del-backups" className="mt-1 size-4 accent-accent" checked={deleteBackups} onChange={() => setDeleteBackups(true)} />
            <span>{t("data.deleteBackupsYes")}</span>
          </label>
          <label className="flex items-start gap-2 text-sm">
            <input type="radio" name="del-backups" className="mt-1 size-4 accent-accent" checked={!deleteBackups} onChange={() => setDeleteBackups(false)} />
            <span>{t("data.deleteBackupsNo")}</span>
          </label>
        </fieldset>
        <Field id="del-phrase" label={t("data.typePhrase", { phrase: DELETE_ALL_PHRASE })}>
          <Input id="del-phrase" dir="ltr" autoComplete="off" value={phrase} onChange={(e) => setPhrase(e.target.value)} />
        </Field>
      </ConfirmDialog>
    </div>
  );
}
