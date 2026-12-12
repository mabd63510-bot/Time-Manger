import { ApiError, api, type AiStatus } from "@time-manger/contracts";
import { Badge, Button, IconButton, Switch, Textarea, cn, focusRing } from "@time-manger/ui";
import {
  Bot,
  CircleAlert,
  CircleCheck,
  Info,
  LoaderCircle,
  Maximize2,
  Mic,
  Minimize2,
  Minus,
  PowerOff,
  RotateCcw,
  Send,
  ServerOff,
  ShieldAlert,
  Volume2,
  Wrench,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { notifyDataChanged } from "../../data/events";
import {
  addUserMessage,
  applyEvent,
  availabilityOf,
  finishStream,
  initialChat,
  setPendingState,
  type AiAvailability,
  type AstaMessage,
  type ChatState,
  type PendingCard,
} from "../../lib/astaChat";
import { apiErrorText } from "../../lib/apiError";
import { aiOffBox, aiUnavailableBox, recordingBadge, recordingDot } from "../../lib/tokens-pending";
import { PendingCardView } from "./PendingCardView";
import { speak, speechLang, speechSupported, stopSpeaking } from "./speak";
import { MAX_RECORD_SECONDS, useRecorder } from "./useRecorder";

const MOBILE_QUERY = "(max-width: 767px)";
const SPEAK_KEY = "tm-asta-speak";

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

const FOCUSABLE = "button:not([disabled]), [href], input:not([disabled]):not([hidden]), textarea:not([disabled]), select:not([disabled]), summary, [tabindex]:not([tabindex=\"-1\"])";

/** ASTA connection state from the authenticated GET /ai/status. */
function useAiStatus(active: boolean): { status: AiStatus | null; availability: AiAvailability; reload: () => void } {
  const [status, setStatus] = useState<AiStatus | null>(null);
  const [failed, setFailed] = useState(false);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!active) return;
    let live = true;
    api.ai
      .status()
      .then((s) => {
        if (!live) return;
        setStatus(s);
        setFailed(false);
      })
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [active, tick]);
  return { status, availability: availabilityOf(status, failed), reload: () => setTick((n) => n + 1) };
}

function useSpeechAvailable(active: boolean): boolean {
  const [available, setAvailable] = useState(false);
  useEffect(() => {
    if (!active) return;
    let live = true;
    api.ai
      .speech()
      .then((s) => live && setAvailable(s.stt["available"] === true))
      .catch(() => live && setAvailable(false));
    return () => {
      live = false;
    };
  }, [active]);
  return available;
}

export function Asta() {
  const { t, i18n } = useTranslation();
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [chat, setChat] = useState<ChatState>(initialChat);
  const [draft, setDraft] = useState("");
  const [draftIsVoice, setDraftIsVoice] = useState(false);
  const [busy, setBusy] = useState(false);
  const [speakReplies, setSpeakReplies] = useState(() => {
    try {
      return window.localStorage.getItem(SPEAK_KEY) === "1" && speechSupported();
    } catch {
      return false;
    }
  });
  const buttonRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const logRef = useRef<HTMLDivElement>(null);
  const wasOpen = useRef(false);
  const abort = useRef<AbortController | null>(null);
  const speakRef = useRef(speakReplies);
  const conversationRef = useRef<string | null>(null);
  const modal = useIsMobile();
  const { status, availability, reload: reloadStatus } = useAiStatus(open);
  const sttAvailable = useSpeechAvailable(open);

  useEffect(() => {
    speakRef.current = speakReplies;
    if (!speakReplies) stopSpeaking();
    try {
      window.localStorage.setItem(SPEAK_KEY, speakReplies ? "1" : "0");
    } catch {
      /* ignore */
    }
  }, [speakReplies]);

  useEffect(() => {
    conversationRef.current = chat.conversationId;
  }, [chat.conversationId]);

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

  useEffect(() => {
    const el = logRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [chat.messages]);

  useEffect(
    () => () => {
      abort.current?.abort();
      stopSpeaking();
    },
    [],
  );

  /** Full-screen (mobile) panel is modal: Tab and Shift+Tab cycle inside it. */
  function trapFocus(e: KeyboardEvent<HTMLElement>) {
    if (e.key !== "Tab") return;
    const nodes = Array.from(panelRef.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? []).filter(
      (n) => n.tabIndex >= 0 && n.getAttribute("aria-hidden") !== "true" && (n.offsetParent !== null || n === document.activeElement),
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

  async function send(e?: FormEvent) {
    e?.preventDefault();
    const text = draft.trim();
    if (!text || busy || availability !== "ready") return;
    const voice = draftIsVoice;
    setDraft("");
    setDraftIsVoice(false);
    setBusy(true);
    stopSpeaking();
    const controller = new AbortController();
    abort.current = controller;
    let state = addUserMessage(chat, text, voice);
    setChat(state);
    let terminal = false;
    try {
      for await (const ev of api.ai.chat({ message: text, conversation_id: conversationRef.current }, controller.signal)) {
        state = applyEvent(state, ev);
        setChat(state);
        if (ev.type === "done" || ev.type === "error") terminal = true;
        if (ev.type === "done" && speakRef.current) speak(ev.content, speechLang(i18n.language));
      }
      if (!terminal) {
        state = finishStream(state, { code: "stream_ended", message: t("asta.streamEnded") });
        setChat(state);
      }
    } catch (ex) {
      if (!(ex instanceof DOMException && ex.name === "AbortError")) {
        const code = ex instanceof ApiError ? ex.code : "unreachable";
        state = finishStream(state, { code, message: apiErrorText(t, ex) });
        setChat(state);
        if (code === "ai_off" || code === "ai_unavailable") reloadStatus();
      }
    } finally {
      setBusy(false);
      abort.current = null;
    }
  }

  async function decide(card: PendingCard, action: "confirm" | "cancel") {
    const id = card.action.id;
    const cid = card.action.conversation_id ?? conversationRef.current;
    setChat((s) => setPendingState(s, id, action === "confirm" ? "confirming" : "waiting"));
    try {
      if (action === "cancel") {
        await api.ai.cancel(id, cid);
        setChat((s) => setPendingState(s, id, "canceled"));
        return;
      }
      const out = await api.ai.confirm(id, cid);
      if (out.status === "executed") {
        setChat((s) => setPendingState(s, id, "executed"));
        notifyDataChanged();
      } else {
        setChat((s) => setPendingState(s, id, "failed", out.error.message ?? out.error.code ?? t("asta.pending.failed")));
      }
    } catch (ex) {
      const text = ex instanceof ApiError && ex.status === 404 ? t("asta.pending.expired") : apiErrorText(t, ex);
      setChat((s) => setPendingState(s, id, "failed", text));
    }
  }

  const [voiceBusy, setVoiceBusy] = useState(false);
  const [voiceMessage, setVoiceMessage] = useState<string | null>(null);
  const [voiceConsent, setVoiceConsent] = useState(false);
  const [showDisclosure, setShowDisclosure] = useState(false);
  const onClip = useCallback(
    async (clip: { blob: Blob; seconds: number }) => {
      setVoiceBusy(true);
      setVoiceMessage(null);
      try {
        const out = await api.ai.transcribe(clip.blob, "auto");
        const text = out.text.trim();
        if (!text) {
          setVoiceMessage(t("asta.voice.noSpeech"));
        } else {
          setDraft((d) => (d.trim() ? `${d.trim()} ${text}` : text));
          setDraftIsVoice(true);
          inputRef.current?.focus();
        }
      } catch (ex) {
        setVoiceMessage(apiErrorText(t, ex));
      } finally {
        setVoiceBusy(false);
      }
    },
    [t],
  );
  const rec = useRecorder({ onClip: (c) => void onClip(c) });

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) void send(e);
  }

  async function allowMic() {
    const ok = await rec.ensurePermission();
    if (ok) {
      setVoiceConsent(true);
      setShowDisclosure(false);
    }
  }

  const ready = availability === "ready";
  const recording = rec.state === "recording";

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
            "tm-glass-panel tm-glass-scope fixed inset-0 z-50 flex flex-col bg-surface text-ink",
            "md:top-0 md:right-0 md:bottom-0 md:left-auto md:border-l md:border-subtle md:shadow-soft",
            expanded ? "md:w-[44rem]" : "md:w-[26rem]",
          )}
        >
          <header className="flex items-start justify-between gap-2 border-b border-subtle p-4">
            <div className="min-w-0">
              <h2 id="asta-title" className="text-lg font-semibold">
                {t("asta.name")}
              </h2>
              <AiStateLine availability={availability} status={status} />
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <IconButton
                aria-label={t("asta.newConversation")}
                icon={<RotateCcw className="size-5" />}
                disabled={busy || chat.messages.length === 0}
                onClick={() => setChat(initialChat)}
              />
              <IconButton
                aria-label={expanded ? t("asta.collapse") : t("asta.expand")}
                aria-pressed={expanded}
                icon={expanded ? <Minimize2 className="size-5" /> : <Maximize2 className="size-5" />}
                className="hidden md:inline-flex"
                onClick={() => setExpanded((v) => !v)}
              />
              <IconButton aria-label={t("asta.minimize")} icon={<Minus className="size-5" />} onClick={() => setOpen(false)} />
            </div>
          </header>

          <p role="status" className="sr-only">
            {busy ? t("asta.answering") : ""}
          </p>
          <div ref={logRef} role="log" aria-live="off" aria-label={t("asta.history")} className="flex-1 space-y-3 overflow-y-auto p-4">
            {chat.messages.length === 0 ? (
              <div className="max-w-[90%] rounded-lg border border-strong bg-surface p-3 text-sm">
                <p className="mb-1 flex items-center gap-1.5 text-xs font-semibold">
                  <Info aria-hidden="true" className="size-4" />
                  {t("asta.systemLabel")}
                </p>
                <p>{ready ? t("asta.introReady") : t("asta.introOff")}</p>
              </div>
            ) : null}
            {chat.messages.map((m, i) =>
              m.role === "user" ? (
                <div key={m.id} className="ms-auto max-w-[85%] rounded-lg bg-accent-soft p-3 text-sm" data-testid="asta-user-message">
                  <p className="mb-1 flex items-center gap-1.5 text-xs font-semibold">
                    {t("asta.you")}
                    {m.voice ? (
                      <Badge icon={<Mic className="size-3.5" />} data-testid="voice-turn-badge">
                        {t("asta.voice.turn")}
                      </Badge>
                    ) : null}
                  </p>
                  <p dir="auto" className="break-words whitespace-pre-wrap">
                    {m.text}
                  </p>
                </div>
              ) : (
                <AstaBubble
                  key={m.id}
                  m={m}
                  onDecide={(c, a) => void decide(c, a)}
                  onEdit={(c) => {
                    // Put the request back in the box to correct it; the proposal is withdrawn.
                    const asked = [...chat.messages.slice(0, i)].reverse().find((x) => x.role === "user");
                    void decide(c, "cancel");
                    setDraft(asked?.text ?? "");
                    setDraftIsVoice(false);
                    inputRef.current?.focus();
                  }}
                />
              ),
            )}
          </div>

          <div className="space-y-3 border-t border-subtle p-4">
            {!ready && availability !== "loading" ? <UnavailableNotice availability={availability} status={status} onRetry={reloadStatus} /> : null}

            {recording ? (
              <p role="status" data-testid="recording-indicator" className={cn("flex items-center gap-2 rounded-md p-2 text-sm font-semibold", recordingBadge)}>
                <span aria-hidden="true" className={cn("size-3 shrink-0 rounded-full motion-safe:animate-pulse", recordingDot)} />
                {t("asta.voice.recording", { seconds: Math.floor(rec.seconds), max: MAX_RECORD_SECONDS })}
              </p>
            ) : null}
            {voiceBusy ? (
              <p role="status" className="flex items-center gap-2 text-sm">
                <LoaderCircle aria-hidden="true" className="size-4 animate-spin motion-reduce:animate-none" />
                {t("asta.voice.transcribing")}
              </p>
            ) : null}
            {voiceMessage || rec.error ? (
              <p role="alert" className="flex items-start gap-2 text-sm font-medium text-status-missed">
                <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                {voiceMessage ?? t(`asta.voice.error.${rec.error}`)}
              </p>
            ) : null}
            {showDisclosure ? (
              <div className="space-y-2 rounded-md border border-strong bg-canvas p-3 text-sm" data-testid="mic-disclosure">
                <p className="font-semibold">{t("asta.voice.consentTitle")}</p>
                <p>{t("asta.voice.consentText")}</p>
                <div className="flex gap-2">
                  <Button size="sm" onClick={() => void allowMic()}>
                    {t("asta.voice.allow")}
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => setShowDisclosure(false)}>
                    {t("common.cancel")}
                  </Button>
                </div>
              </div>
            ) : null}

            <form onSubmit={(e) => void send(e)} className="space-y-2">
              <label htmlFor="asta-input" className="sr-only">
                {t("asta.inputLabel")}
              </label>
              <Textarea
                id="asta-input"
                ref={inputRef}
                value={draft}
                dir="auto"
                rows={2}
                disabled={!ready}
                placeholder={ready ? t("asta.placeholder") : t("asta.placeholderOff")}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={onKeyDown}
              />
              {draftIsVoice && draft ? (
                <p className="flex items-center gap-1.5 text-xs" data-testid="voice-draft-note">
                  <Mic aria-hidden="true" className="size-3.5" />
                  {t("asta.voice.reviewNote")}
                </p>
              ) : null}
              <div className="flex flex-wrap items-center gap-2">
                <VoiceButton
                  available={sttAvailable}
                  consent={voiceConsent}
                  recording={recording}
                  busy={voiceBusy}
                  onAskConsent={() => setShowDisclosure(true)}
                  onStart={() => void rec.start()}
                  onStop={rec.stop}
                />
                <label className="flex items-center gap-2 text-sm">
                  <Switch
                    checked={speakReplies}
                    disabled={!speechSupported()}
                    onCheckedChange={setSpeakReplies}
                    aria-label={t("asta.speak.label")}
                  />
                  <Volume2 aria-hidden="true" className="size-4" />
                  <span>{speechSupported() ? t("asta.speak.label") : t("asta.speak.unsupported")}</span>
                </label>
                <Badge className="ms-auto hidden sm:inline-flex">{t("asta.localOnly")}</Badge>
                <Button type="submit" disabled={!draft.trim() || busy || !ready} className="ms-auto sm:ms-0">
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

function AiStateLine({ availability, status }: { availability: AiAvailability; status: AiStatus | null }) {
  const { t } = useTranslation();
  const map = {
    loading: { icon: LoaderCircle, text: t("asta.state.loading"), spin: true },
    off: { icon: PowerOff, text: t("asta.state.off"), spin: false },
    unavailable: { icon: ServerOff, text: t("asta.state.unavailable"), spin: false },
    ready: { icon: CircleCheck, text: t("asta.state.ready"), spin: false },
    error: { icon: ServerOff, text: t("asta.state.error"), spin: false },
  } as const;
  const m = map[availability];
  const Icon = m.icon;
  return (
    <p role="status" className="mt-1 flex items-center gap-1.5 text-sm" data-testid="asta-state" data-availability={availability}>
      <Icon aria-hidden="true" className={cn("size-4 shrink-0", m.spin && "animate-spin motion-reduce:animate-none")} />
      <span>
        {t("asta.localAi")}: <strong>{m.text}</strong>
        {availability === "ready" && status ? <span dir="ltr"> ({status.configured.chat_model})</span> : null}
      </span>
    </p>
  );
}

function UnavailableNotice({ availability, status, onRetry }: { availability: AiAvailability; status: AiStatus | null; onRetry: () => void }) {
  const { t } = useTranslation();
  const off = availability === "off";
  return (
    <div className={cn("space-y-2 rounded-md p-3 text-sm", off ? aiOffBox : aiUnavailableBox)} data-testid="ai-notice">
      <p className="flex items-start gap-2 font-semibold">
        {off ? <PowerOff aria-hidden="true" className="mt-0.5 size-4 shrink-0" /> : <ServerOff aria-hidden="true" className="mt-0.5 size-4 shrink-0" />}
        {off ? t("asta.off.title") : availability === "error" ? t("asta.error.title") : t("asta.unavailable.title")}
      </p>
      <p>{off ? t("asta.off.text") : availability === "error" ? t("asta.error.text") : t("asta.unavailable.text")}</p>
      {availability === "unavailable" && status?.detail ? (
        <p dir="auto" className="break-words text-xs">
          {status.detail}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {off || availability === "unavailable" ? (
          <Link to="/settings" className={cn("inline-flex h-8 items-center rounded-md border border-strong bg-surface px-3 text-sm font-medium text-ink", focusRing)}>
            {t("asta.openSettings")}
          </Link>
        ) : null}
        <Button size="sm" variant="secondary" onClick={onRetry}>
          {t("common.retry")}
        </Button>
      </div>
    </div>
  );
}

function VoiceButton(props: {
  available: boolean;
  consent: boolean;
  recording: boolean;
  busy: boolean;
  onAskConsent: () => void;
  onStart: () => void;
  onStop: () => void;
}) {
  const { t } = useTranslation();
  const { available, consent, recording, busy } = props;
  if (!available) {
    return (
      <>
        <IconButton variant="secondary" aria-label={t("asta.mic")} aria-describedby="asta-voice-off" icon={<Mic className="size-5" />} disabled />
        <span id="asta-voice-off" className="text-xs">
          {t("asta.voice.off")}
        </span>
      </>
    );
  }
  if (!consent) {
    return (
      <Button variant="secondary" onClick={props.onAskConsent}>
        <Mic aria-hidden="true" className="size-4" />
        {t("asta.voice.enable")}
      </Button>
    );
  }
  // Push to talk: hold the pointer or hold Space/Enter; releasing, leaving or blurring stops and sends.
  return (
    <button
      type="button"
      aria-pressed={recording}
      aria-label={recording ? t("asta.voice.release") : t("asta.voice.hold")}
      disabled={busy}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture?.(e.pointerId);
        props.onStart();
      }}
      onPointerUp={props.onStop}
      onPointerCancel={props.onStop}
      onKeyDown={(e) => {
        if ((e.key === " " || e.key === "Enter") && !e.repeat) {
          e.preventDefault();
          props.onStart();
        }
      }}
      onKeyUp={(e) => {
        if (e.key === " " || e.key === "Enter") {
          e.preventDefault();
          props.onStop();
        }
      }}
      onBlur={props.onStop}
      className={cn(
        "inline-flex h-10 items-center gap-2 rounded-md border border-strong px-3 text-sm font-medium select-none disabled:cursor-not-allowed disabled:opacity-60",
        recording ? recordingBadge : "bg-surface text-ink hover:bg-accent-soft",
        focusRing,
      )}
    >
      <Mic aria-hidden="true" className="size-4" />
      {recording ? t("asta.voice.release") : t("asta.voice.hold")}
    </button>
  );
}

function AstaBubble({ m, onDecide, onEdit }: { m: AstaMessage; onDecide: (c: PendingCard, a: "confirm" | "cancel") => void; onEdit: (c: PendingCard) => void }) {
  const { t } = useTranslation();
  return (
    <div className="max-w-[92%] space-y-2 rounded-lg border border-strong bg-surface p-3 text-sm" data-testid="asta-message">
      <p className="flex items-center gap-1.5 text-xs font-semibold">
        <Bot aria-hidden="true" className="size-4" />
        {t("asta.name")}
        {m.streaming ? (
          <span className="flex items-center gap-1 font-normal">
            <LoaderCircle aria-hidden="true" className="size-3.5 animate-spin motion-reduce:animate-none" />
            {t("asta.answering")}
          </span>
        ) : null}
      </p>
      {/* Model output is untrusted text: React renders it as text, never as HTML. */}
      {m.text ? (
        <p dir="auto" className="break-words whitespace-pre-wrap" data-testid="asta-text">
          {m.text}
        </p>
      ) : null}
      {m.tools.length > 0 ? (
        <ul className="space-y-0.5 text-xs" aria-label={t("asta.tools")}>
          {m.tools.map((x, i) => (
            <li key={i} className="flex items-center gap-1.5">
              <Wrench aria-hidden="true" className="size-3.5 shrink-0" />
              <code dir="ltr">{x.name}</code>
              <span>{t(`asta.toolStatus.${x.status}`, { defaultValue: x.status })}</span>
              {x.error ? <code dir="ltr">{x.error}</code> : null}
            </li>
          ))}
        </ul>
      ) : null}
      {m.pending.map((c) => (
        <PendingCardView key={c.action.id} card={c} onConfirm={() => onDecide(c, "confirm")} onCancel={() => onDecide(c, "cancel")} onEdit={() => onEdit(c)} />
      ))}
      {m.tainted ? (
        <p className="flex items-start gap-1.5 text-xs" role="note">
          <ShieldAlert aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
          {t("asta.tainted")}
        </p>
      ) : null}
      {m.truncated ? (
        <p className="flex items-start gap-1.5 text-xs" role="note">
          <Info aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
          {t("asta.truncated")}
        </p>
      ) : null}
      {m.error ? (
        <p role="alert" className="flex items-start gap-1.5 font-medium text-status-missed" data-testid="asta-error">
          <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          <span dir="auto" className="break-words">
            {t(`apiError.${m.error.code}`, { defaultValue: m.error.message })}
          </span>
        </p>
      ) : null}
    </div>
  );
}
