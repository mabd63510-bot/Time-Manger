import { Badge, Button, IconButton, Textarea, cn, focusRing } from "@time-manger/ui";
import {
  Bot,
  Info,
  Maximize2,
  Mic,
  Minimize2,
  Minus,
  Paperclip,
  Send,
  WifiOff,
} from "lucide-react";
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";

const MOBILE_QUERY = "(max-width: 767px)";

/** True below the md breakpoint, where the panel is full screen and therefore modal. */
function useIsMobile(): boolean {
  const [mobile, setMobile] = useState(() => typeof window.matchMedia === "function" && window.matchMedia(MOBILE_QUERY).matches);
  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia(MOBILE_QUERY);
    const on = () => setMobile(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return mobile;
}

const FOCUSABLE = "button:not([disabled]), [href], input:not([disabled]):not([hidden]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex=\"-1\"])";
import { useTranslation } from "react-i18next";

type Message = { id: number; role: "user"; text: string } | { id: number; role: "system"; key: string };

/**
 * ASTA floating button + panel (Phase 1 shell only).
 * No AI is connected: user messages get a clearly labeled system notice, never a simulated answer.
 * No microphone permission is requested and attachments are never uploaded or processed.
 */
export function Asta() {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [messages, setMessages] = useState<Message[]>([{ id: 0, role: "system", key: "asta.intro" }]);
  const [draft, setDraft] = useState("");
  const [files, setFiles] = useState<string[]>([]);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const nextId = useRef(1);
  const wasOpen = useRef(false);
  const panelRef = useRef<HTMLElement>(null);
  const modal = useIsMobile();

  useEffect(() => {
    if (open) inputRef.current?.focus();
    else if (wasOpen.current) buttonRef.current?.focus();
    wasOpen.current = open;
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  /** Full-screen (mobile) panel is modal: Tab and Shift+Tab cycle inside it. */
  function trapFocus(e: KeyboardEvent<HTMLElement>) {
    if (e.key !== "Tab") return;
    const nodes = Array.from(panelRef.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? []).filter(
      (n) => n.offsetParent !== null || n === document.activeElement,
    );
    const first = nodes[0];
    const last = nodes[nodes.length - 1];
    if (!first || !last) return;
    const active = document.activeElement;
    if (e.shiftKey && (active === first || !panelRef.current?.contains(active))) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && (active === last || !panelRef.current?.contains(active))) {
      e.preventDefault();
      first.focus();
    }
  }

  function send(e?: FormEvent) {
    e?.preventDefault();
    const text = draft.trim();
    if (!text) return;
    const a = nextId.current++;
    const b = nextId.current++;
    setMessages((m) => [
      ...m,
      { id: a, role: "user", text },
      { id: b, role: "system", key: "asta.notice" },
    ]);
    setDraft("");
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) send(e);
  }

  return (
    <aside aria-label={t("asta.name")}>
      <button
        ref={buttonRef}
        type="button"
        aria-label={t("asta.open")}
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        // Documented exception (docs/DESIGN_SYSTEM.md section 7): physical bottom-right in all locales.
        className={cn(
          "fixed right-4 bottom-20 z-40 grid size-14 place-items-center rounded-full bg-accent text-on-accent shadow-soft md:right-6 md:bottom-6",
          "hover:opacity-90",
          open && "invisible",
          focusRing,
        )}
      >
        <Bot aria-hidden="true" className="size-7" />
      </button>

      {open ? (
        <section
          role="dialog"
          ref={panelRef}
          aria-modal={modal ? "true" : "false"}
          onKeyDown={modal ? trapFocus : undefined}
          aria-labelledby="asta-title"
          className={cn(
            "fixed inset-0 z-50 flex flex-col bg-surface text-ink",
            "md:top-0 md:right-0 md:bottom-0 md:left-auto md:border-l md:border-subtle md:shadow-soft",
            expanded ? "md:w-[44rem]" : "md:w-[26rem]",
          )}
        >
          <header className="flex items-start justify-between gap-2 border-b border-subtle p-4">
            <div className="min-w-0">
              <h2 id="asta-title" className="text-lg font-semibold">
                {t("asta.name")}
              </h2>
              <p role="status" className="mt-1 flex items-center gap-1.5 text-sm">
                <WifiOff aria-hidden="true" className="size-4 shrink-0" />
                <span>
                  {t("asta.localAi")}: <strong>{t("common.notConnected")}</strong>
                </span>
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <IconButton
                aria-label={expanded ? t("asta.collapse") : t("asta.expand")}
                aria-pressed={expanded}
                icon={expanded ? <Minimize2 className="size-5" /> : <Maximize2 className="size-5" />}
                className="hidden md:inline-flex"
                onClick={() => setExpanded((v) => !v)}
              />
              <IconButton
                aria-label={t("asta.minimize")}
                icon={<Minus className="size-5" />}
                onClick={() => setOpen(false)}
              />
            </div>
          </header>

          <div
            role="log"
            aria-live="polite"
            aria-label={t("asta.history")}
            className="flex-1 space-y-3 overflow-y-auto p-4"
          >
            {messages.map((m) =>
              m.role === "user" ? (
                <div key={m.id} className="ms-auto max-w-[85%] rounded-lg bg-accent-soft p-3 text-sm">
                  <p className="mb-1 text-xs font-semibold">{t("asta.you")}</p>
                  <p dir="auto" className="break-words whitespace-pre-wrap">
                    {m.text}
                  </p>
                </div>
              ) : (
                <div key={m.id} className="max-w-[90%] rounded-lg border border-strong bg-surface p-3 text-sm">
                  <p className="mb-1 flex items-center gap-1.5 text-xs font-semibold">
                    <Info aria-hidden="true" className="size-4" />
                    {t("asta.systemLabel")}
                  </p>
                  <p>{t(m.key)}</p>
                </div>
              ),
            )}
          </div>

          <div className="space-y-3 border-t border-subtle p-4">
            <p
              id="asta-voice"
              className="flex items-center gap-2 rounded-md border border-subtle bg-canvas p-2 text-sm text-ink"
            >
              <Mic aria-hidden="true" className="size-4 shrink-0" />
              {t("asta.voiceUnavailable")}
            </p>
            {files.length > 0 ? (
              <div className="text-sm">
                <p className="flex items-center gap-1.5 font-medium">
                  <Info aria-hidden="true" className="size-4" />
                  {t("asta.attachNotice")}
                </p>
                <ul className="mt-1 list-disc ps-6">
                  {files.map((f) => (
                    <li key={f} dir="auto">
                      {f}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            <form onSubmit={send} className="space-y-2">
              <label htmlFor="asta-input" className="sr-only">
                {t("asta.inputLabel")}
              </label>
              <Textarea
                id="asta-input"
                ref={inputRef}
                value={draft}
                dir="auto"
                rows={2}
                placeholder={t("asta.placeholder")}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={onKeyDown}
              />
              <div className="flex items-center gap-2">
                <input
                  ref={fileRef}
                  type="file"
                  multiple
                  hidden
                  tabIndex={-1}
                  onChange={(e) => setFiles(Array.from(e.target.files ?? []).map((f) => f.name))}
                />
                <IconButton
                  variant="secondary"
                  aria-label={t("asta.attach")}
                  icon={<Paperclip className="size-5" />}
                  onClick={() => fileRef.current?.click()}
                />
                <IconButton
                  variant="secondary"
                  aria-label={t("asta.mic")}
                  aria-describedby="asta-voice"
                  icon={<Mic className="size-5" />}
                  disabled
                />
                <Badge className="ms-auto hidden sm:inline-flex">{t("asta.localOnly")}</Badge>
                <Button type="submit" disabled={!draft.trim()} className="ms-auto sm:ms-0">
                  <Send aria-hidden="true" className="size-4 rtl:-scale-x-100" />
                  {t("asta.send")}
                </Button>
              </div>
            </form>
          </div>
        </section>
      ) : null}
    </aside>
  );
}
