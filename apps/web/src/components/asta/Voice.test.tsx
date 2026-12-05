import { api, type AiStatus, type ChatEvent } from "@time-manger/contracts";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "../../i18n";
import { Asta } from "./Asta";

const ready: AiStatus = {
  provider: "ollama",
  enabled: true,
  healthy: true,
  detail: "",
  installed_models: [],
  missing_models: [],
  configured: { chat_model: "m", extraction_model: "m", embedding_model: "e", num_ctx: 8192, keep_alive: null },
  metrics: null,
};

interface FakeProcessor {
  onaudioprocess: ((e: unknown) => void) | null;
  connect: () => void;
  disconnect: () => void;
}
let processor: FakeProcessor;
const stopTrack = vi.fn();

class FakeAudioContext {
  sampleRate = 48_000;
  destination = {};
  createMediaStreamSource() {
    return { connect: vi.fn(), disconnect: vi.fn() };
  }
  createScriptProcessor() {
    processor = { onaudioprocess: null, connect: vi.fn(), disconnect: vi.fn() };
    return processor;
  }
  close() {
    return Promise.resolve();
  }
}

async function* once(list: ChatEvent[]) {
  for (const e of list) yield e;
}

beforeEach(() => {
  stopTrack.mockClear();
  vi.stubGlobal("AudioContext", FakeAudioContext);
  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true,
    value: { getUserMedia: vi.fn().mockResolvedValue({ getTracks: () => [{ stop: stopTrack }] }) },
  });
  vi.spyOn(api.ai, "status").mockResolvedValue(ready);
  vi.spyOn(api.ai, "speech").mockResolvedValue({ stt: { available: true, provider: "whisper_cpp" }, tts: { provider: "client" } });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("voice input", () => {
  it("asks for explicit consent, shows the recording indicator, transcribes 16 kHz mono WAV and marks the turn as voice", async () => {
    const transcribe = vi.spyOn(api.ai, "transcribe").mockResolvedValue({ text: "add milk to my list", language: "en", audio_seconds: 1, duration_ms: 10, provider: "whisper_cpp", model: "small" });
    const chat = vi.spyOn(api.ai, "chat").mockImplementation(() =>
      once([{ type: "done", content: "ok", usage: { prompt_tokens: 1, completion_tokens: 1 }, tool_calls: 0, pending: [], tainted: false, truncated: false, conversation_id: "c" }]),
    );
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <Asta />
      </MemoryRouter>,
    );
    await user.click(screen.getByRole("button", { name: "Open ASTA assistant" }));

    // No microphone access before the user agrees.
    expect(navigator.mediaDevices.getUserMedia).not.toHaveBeenCalled();
    await user.click(await screen.findByRole("button", { name: "Enable voice input" }));
    expect(screen.getByTestId("mic-disclosure")).toHaveTextContent("never stored");
    expect(navigator.mediaDevices.getUserMedia).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Allow microphone" }));
    await waitFor(() => expect(navigator.mediaDevices.getUserMedia).toHaveBeenCalledTimes(1));
    expect(stopTrack).toHaveBeenCalled(); // the probe stream is closed at once

    const talk = await screen.findByRole("button", { name: "Hold to talk" });
    fireEvent.pointerDown(talk);
    expect(await screen.findByTestId("recording-indicator")).toHaveTextContent("Recording");
    expect(talk).toHaveAttribute("aria-pressed", "true");

    // One second of audio at 48 kHz arrives from the microphone.
    processor.onaudioprocess?.({ inputBuffer: { getChannelData: () => new Float32Array(48_000).fill(0.1), length: 48_000 } });
    fireEvent.pointerUp(screen.getByRole("button", { name: "Release to send" }));

    await waitFor(() => expect(transcribe).toHaveBeenCalledTimes(1));
    const blob = transcribe.mock.calls[0]![0];
    expect(blob.type).toBe("audio/wav");
    const view = new DataView(await blob.arrayBuffer());
    expect(view.getUint32(24, true)).toBe(16_000);
    expect(view.getUint16(22, true)).toBe(1);
    expect(view.getUint16(34, true)).toBe(16);
    expect(screen.queryByTestId("recording-indicator")).toBeNull();

    await waitFor(() => expect(screen.getByLabelText("Message ASTA")).toHaveValue("add milk to my list"));
    expect(screen.getByTestId("voice-draft-note")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Send" }));
    expect(await screen.findByTestId("voice-turn-badge")).toHaveTextContent("Voice");
    expect(chat).toHaveBeenCalledTimes(1);
  });

  it("shows the browser's block as an error and never records", async () => {
    (navigator.mediaDevices.getUserMedia as ReturnType<typeof vi.fn>).mockRejectedValue(new DOMException("no", "NotAllowedError"));
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <Asta />
      </MemoryRouter>,
    );
    await user.click(screen.getByRole("button", { name: "Open ASTA assistant" }));
    await user.click(await screen.findByRole("button", { name: "Enable voice input" }));
    await user.click(screen.getByRole("button", { name: "Allow microphone" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Microphone access was blocked");
    expect(screen.queryByRole("button", { name: "Hold to talk" })).toBeNull();
  });
});
