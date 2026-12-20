import { Button, IconButton } from "@time-manger/ui";
import { Copy, X } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate } from "react-router";
import { draftToRestore, rememberScreen, saveDraft, screenToRestore, snapshotDraft, type Draft } from "../lib/lastScreen";

/**
 * Android app only (mounted by Shell): keeps the current screen and any typed form text, and after Android kills the app
 * in the background reopens that screen and offers the kept text (lib/lastScreen).
 */
export function PhoneRestore() {
  const { t } = useTranslation();
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const [draft, setDraft] = useState<Draft | null>(() => draftToRestore());
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const target = screenToRestore();
    (globalThis as { __tmRestored?: boolean }).__tmRestored = false; // once per start
    if (target && target !== window.location.pathname + window.location.search) void navigate(target, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only on the first render after a start
  }, []);

  useEffect(() => {
    rememberScreen(pathname + search);
  }, [pathname, search]);

  useEffect(() => {
    const onVisibility = () => saveDraft(document.visibilityState === "hidden" ? snapshotDraft() : null);
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, []);

  if (!draft) return null;
  const text = draft.fields.map((f) => f.value).join("\n");
  const close = () => {
    setDraft(null);
    saveDraft(null);
  };
  return (
    <div role="status" data-testid="phone-draft" className="fixed inset-x-3 top-20 z-40 mx-auto max-w-md space-y-2 rounded-lg border border-strong bg-surface p-3 text-sm text-ink shadow-soft">
      <div className="flex items-start justify-between gap-2">
        <p className="font-semibold" dir="auto">
          {t("phoneRestore.title", { title: draft.title })}
        </p>
        <IconButton aria-label={t("phoneRestore.dismiss")} icon={<X className="size-4" />} className="size-8 shrink-0" onClick={close} />
      </div>
      <p>{t("phoneRestore.lead")}</p>
      <p dir="auto" className="max-h-32 overflow-y-auto whitespace-pre-wrap rounded-md bg-canvas p-2">
        {text}
      </p>
      <Button
        size="sm"
        variant="secondary"
        onClick={() => {
          void navigator.clipboard?.writeText(text).then(() => setCopied(true), () => undefined);
        }}
      >
        <Copy aria-hidden="true" className="size-4" />
        {copied ? t("phoneRestore.copied") : t("phoneRestore.copy")}
      </Button>
    </div>
  );
}
