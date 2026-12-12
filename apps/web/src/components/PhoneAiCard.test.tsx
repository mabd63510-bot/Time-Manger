import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import "../i18n";
import { astaSystemPrompt, localAi, type LocalAiStatus } from "../lib/localAi";
import { PhoneAiCard } from "./PhoneAiCard";

type G = { Capacitor?: unknown };

function fakePhone(status: Partial<LocalAiStatus>) {
  let partial: ((e: { text: string }) => void) | null = null;
  const plugin = {
    status: vi.fn(async () => ({ modelPresent: true, modelPath: "/ext/models/gemma-4-E2B-it.litertlm", modelBytes: 2_588_147_712, loaded: false, backend: null, busy: false, ...status })),
    load: vi.fn(async () => ({ backend: "cpu", loadSeconds: 9.4 })),
    generate: vi.fn(async () => {
      partial?.({ text: "1. Lab report " });
      partial?.({ text: "until 16:00" });
      return { text: "1. Lab report until 16:00", seconds: 6.2, firstTokenSeconds: 1.3, outputChars: 25, backend: "cpu", decodeTokensPerSecond: 11.5 };
    }),
    cancel: vi.fn(async () => undefined),
    unload: vi.fn(async () => undefined),
    download: vi.fn(async () => ({ state: "running" as const })),
    downloadStatus: vi.fn(async () => ({ state: "none" as string, bytes: 0, total: 2_588_147_712 })),
    cancelDownload: vi.fn(async () => undefined),
    addListener: vi.fn(async (_e: string, fn: (e: { text: string }) => void) => {
      partial = fn;
      return { remove: async () => undefined };
    }),
  };
  const probe = { getCapabilities: vi.fn(async () => ({ device: "samsung SM-F776", release: "17", totalRamMb: 11_800, freeStorageMb: 90_000, onDeviceModel: "gemma-4-e2b", systemModel: "gemini-nano" })) };
  (globalThis as G).Capacitor = { isNativePlatform: () => true, Plugins: { LocalAi: plugin, AiProbe: probe } };
  return plugin;
}

afterEach(() => {
  delete (globalThis as G).Capacitor;
});

describe("PhoneAiCard", () => {
  it("is not shown outside the Android app", () => {
    const { container } = render(<PhoneAiCard />);
    expect(container).toBeEmptyDOMElement();
    expect(localAi()).toBeNull();
  });

  it("says where to copy the model when it is missing", async () => {
    fakePhone({ modelPresent: false, modelBytes: 0 });
    render(<PhoneAiCard />);
    expect(await screen.findByTestId("phone-ai-missing")).toHaveTextContent("/ext/models/gemma-4-E2B-it.litertlm");
    expect(screen.queryByTestId("phone-ai-start")).toBeNull();
  });

  it("downloads the model when it is missing and shows the progress", async () => {
    const plugin = fakePhone({ modelPresent: false, modelBytes: 0 });
    render(<PhoneAiCard />);
    await userEvent.click(await screen.findByTestId("phone-ai-download-start"));
    expect(plugin.download).toHaveBeenCalledOnce();
    plugin.downloadStatus.mockResolvedValue({ state: "running", bytes: 1_300_000_000, total: 2_588_147_712 });
    expect(await screen.findByText("Downloading 1.3 GB of 2.6 GB…", {}, { timeout: 4000 })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cancel download" })).toBeInTheDocument();
  });

  it("starts the model, streams the answer and shows the speed", async () => {
    const plugin = fakePhone({});
    render(<PhoneAiCard />);
    expect(await screen.findByTestId("phone-ai-caps")).toHaveTextContent("This phone can run the model.");
    await userEvent.click(await screen.findByTestId("phone-ai-start"));
    expect(await screen.findByTestId("phone-ai-ready")).toHaveTextContent("CPU, started in 9 s");
    await userEvent.click(screen.getByTestId("phone-ai-ask"));
    await waitFor(() => expect(screen.getByTestId("phone-ai-answer")).toHaveTextContent("1. Lab report until 16:00"));
    expect(screen.getByTestId("phone-ai-stats")).toHaveTextContent("11.5 tokens per second");
    const arg = plugin.generate.mock.calls[0] as unknown as [{ system: string; maxTokens: number }];
    expect(arg[0].system).toContain("You are ASTA");
    expect(arg[0].maxTokens).toBe(400);
  });
});

describe("astaSystemPrompt", () => {
  it("asks for the user's language", () => {
    const now = new Date(2026, 11, 12, 9, 5);
    expect(astaSystemPrompt("he", now)).toContain("Answer in Hebrew");
    expect(astaSystemPrompt("ar", now)).toContain("Answer in Arabic");
    expect(astaSystemPrompt("en", now)).toContain("09:05");
  });
});
