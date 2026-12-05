import { useCallback, useEffect, useRef, useState } from "react";
import { toWavBlob } from "../../lib/wav";

export type RecorderState = "idle" | "recording";
export type RecorderError = "denied" | "no_device" | "unsupported" | "failed" | "too_short";

export const MAX_RECORD_SECONDS = 110; // the backend refuses clips over 120 s
const MIN_RECORD_SECONDS = 0.4;

interface Options {
  /** Called with the finished 16 kHz mono WAV. */
  onClip: (clip: { blob: Blob; seconds: number }) => void;
}

function errorKind(e: unknown): RecorderError {
  const name = e instanceof DOMException ? e.name : "";
  if (name === "NotAllowedError" || name === "SecurityError") return "denied";
  if (name === "NotFoundError" || name === "OverconstrainedError") return "no_device";
  return "failed";
}

/**
 * Push-to-talk microphone capture with the Web Audio API (no dependency). Audio exists only in memory while
 * the button is held; nothing is stored. `ensurePermission` opens and immediately closes a stream so the
 * browser shows its permission prompt after the user has read our own explanation.
 */
export function useRecorder({ onClip }: Options) {
  const [state, setState] = useState<RecorderState>("idle");
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState<RecorderError | null>(null);
  const session = useRef<{ stop: () => void } | null>(null);
  const pendingStop = useRef(false);
  const starting = useRef(false);
  const onClipRef = useRef(onClip);
  useEffect(() => {
    onClipRef.current = onClip;
  });

  const supported = typeof navigator !== "undefined" && !!navigator.mediaDevices?.getUserMedia && typeof AudioContext !== "undefined";

  const ensurePermission = useCallback(async (): Promise<boolean> => {
    if (!supported) {
      setError("unsupported");
      return false;
    }
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: true });
      s.getTracks().forEach((tr) => tr.stop());
      setError(null);
      return true;
    } catch (e) {
      setError(errorKind(e));
      return false;
    }
  }, [supported]);

  const stop = useCallback(() => {
    if (session.current) session.current.stop();
    else if (starting.current) pendingStop.current = true; // released before the stream was ready
  }, []);

  const start = useCallback(async () => {
    if (session.current || starting.current) return;
    if (!supported) return setError("unsupported");
    setError(null);
    starting.current = true;
    pendingStop.current = false;
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } });
    } catch (e) {
      starting.current = false;
      return setError(errorKind(e));
    }
    starting.current = false;
    if (pendingStop.current) {
      stream.getTracks().forEach((tr) => tr.stop());
      return;
    }
    const ctx = new AudioContext();
    const source = ctx.createMediaStreamSource(stream);
    // ScriptProcessorNode is deprecated but universally available and needs no separate worklet file.
    const processor = ctx.createScriptProcessor(4096, 1, 1);
    const chunks: Float32Array[] = [];
    let samples = 0;
    let finished = false;
    const timer = window.setInterval(() => setSeconds(samples / ctx.sampleRate), 250);

    const finish = () => {
      if (finished) return;
      finished = true;
      window.clearInterval(timer);
      processor.onaudioprocess = null;
      source.disconnect();
      processor.disconnect();
      stream.getTracks().forEach((tr) => tr.stop());
      const rate = ctx.sampleRate;
      void ctx.close();
      session.current = null;
      setState("idle");
      setSeconds(0);
      const clip = toWavBlob(chunks, rate);
      if (clip.seconds < MIN_RECORD_SECONDS) setError("too_short");
      else onClipRef.current(clip);
    };

    processor.onaudioprocess = (ev) => {
      chunks.push(new Float32Array(ev.inputBuffer.getChannelData(0)));
      samples += ev.inputBuffer.length;
      if (samples / ctx.sampleRate >= MAX_RECORD_SECONDS) finish();
    };
    source.connect(processor);
    processor.connect(ctx.destination); // required for the node to run; it writes no output
    session.current = { stop: finish };
    setState("recording");
  }, [supported]);

  // Release the microphone if the panel unmounts mid-recording.
  useEffect(() => () => session.current?.stop(), []);

  return { state, seconds, error, supported, start, stop, ensurePermission, clearError: () => setError(null) };
}
