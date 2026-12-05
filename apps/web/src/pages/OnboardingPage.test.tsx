import { api, type AiStatus, type HardwareOut, type PreferencesOut } from "@time-manger/contracts";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "../i18n";
import { setLocale } from "../i18n";
import { FirstRunGate } from "../components/FirstRunGate";
import { PreferencesProvider } from "../data/prefs";
import { ONBOARDING_KEY, loadState } from "../lib/onboarding";
import { OnboardingPage } from "./OnboardingPage";

const prefs: PreferencesOut = {
  timezone: "UTC",
  locale: "en",
  week_start: "monday",
  default_slot_minutes: 30,
  work_start: "09:00",
  work_end: "17:00",
  work_days: [1, 2, 3, 4, 5],
  buffer_minutes: 0,
  preferred_time_of_day: "any",
  updated_at: "2026-01-01T00:00:00Z",
} as PreferencesOut;

const hardware: HardwareOut = {
  os_family: "TestOS",
  os_release: "1",
  cpu_cores: 8,
  ram_gb: 16,
  recommendation: {
    tier: "standard",
    models: [
      { role: "chat", name: "qwen3.5:4b-q4_K_M", size_gb: 3.3, license: "Apache-2.0", pull_command: "ollama pull qwen3.5:4b-q4_K_M" },
      { role: "embedding", name: "bge-m3", size_gb: 1.2, license: "MIT", pull_command: "ollama pull bge-m3" },
    ],
    total_download_gb: 4.5,
    notes: ["gpu_not_probed"],
  },
};

const aiStatus = { provider: "none", enabled: false, healthy: false, detail: "off", installed_models: [], missing_models: [], configured: { chat_model: "m", extraction_model: "m", embedding_model: "e", num_ctx: 1, keep_alive: null }, metrics: null } as AiStatus;

function mount(path = "/onboarding") {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <PreferencesProvider>
        <FirstRunGate>
          <Routes>
            <Route path="onboarding" element={<OnboardingPage />} />
            <Route path="*" element={<p>dashboard</p>} />
          </Routes>
        </FirstRunGate>
      </PreferencesProvider>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  window.localStorage.clear();
  setLocale("en", false);
  vi.spyOn(api.preferences, "get").mockResolvedValue(prefs);
  vi.spyOn(api.preferences, "update").mockImplementation((b) => Promise.resolve({ ...prefs, ...b } as PreferencesOut));
  vi.spyOn(api.profile, "get").mockResolvedValue({ id: "1", display_name: "", updated_at: "2026-01-01T00:00:00Z" });
  vi.spyOn(api.profile, "update").mockResolvedValue({ id: "1", display_name: "Sam", updated_at: "2026-01-01T00:00:00Z" });
  vi.spyOn(api.ai, "status").mockResolvedValue(aiStatus);
  vi.spyOn(api.system, "hardware").mockResolvedValue(hardware);
});
afterEach(() => vi.restoreAllMocks());

describe("onboarding flow", () => {
  it("redirects a first run to the wizard and walks all steps without asking permissions", async () => {
    const notify = vi.fn();
    vi.stubGlobal("Notification", Object.assign(function () {}, { permission: "default", requestPermission: notify }));
    const user = userEvent.setup();
    mount("/calendar");
    expect(await screen.findByRole("heading", { level: 1, name: "Welcome to Time Manger" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Start setup" }));
    await screen.findByRole("heading", { level: 1, name: "About you" });
    await user.type(screen.getByLabelText("Display name"), "Sam");
    await user.click(screen.getByRole("button", { name: "Continue" }));
    expect(api.profile.update).toHaveBeenCalledWith({ display_name: "Sam" });
    expect(api.preferences.update).toHaveBeenCalled();

    await screen.findByRole("heading", { level: 1, name: "Language and theme" });
    await user.click(screen.getByRole("button", { name: "Continue" }));

    await screen.findByRole("heading", { level: 1, name: "AI assistant" });
    expect(screen.getByRole("radio", { name: /No AI/ })).toBeChecked();
    await user.click(screen.getByRole("radio", { name: /Local AI with Ollama/ }));
    expect(await screen.findByText("TestOS 1")).toBeInTheDocument();
    expect(screen.getByTestId("ob-commands")).toHaveTextContent("ollama pull qwen3.5:4b-q4_K_M");
    await user.click(screen.getByRole("button", { name: "Continue" }));

    await screen.findByRole("heading", { level: 1, name: "Permissions" });
    expect(notify).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Continue" }));
    expect(notify).not.toHaveBeenCalled();

    await screen.findByRole("heading", { level: 1, name: "You are ready" });
    await user.click(screen.getByRole("button", { name: "Open the dashboard" }));
    expect(await screen.findByText("dashboard")).toBeInTheDocument();
    expect(loadState()).toEqual({ status: "completed", step: 5, ai: "ollama" });
    vi.unstubAllGlobals();
  });

  it("asks the browser only after an explicit click", async () => {
    const request = vi.fn().mockResolvedValue("granted");
    vi.stubGlobal("Notification", Object.assign(function () {}, { permission: "default", requestPermission: request }));
    window.localStorage.setItem(ONBOARDING_KEY, JSON.stringify({ status: "in_progress", step: 4, ai: "none" }));
    const user = userEvent.setup();
    mount();
    await screen.findByRole("heading", { level: 1, name: "Permissions" });
    expect(request).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Allow Notifications" }));
    expect(request).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.getAllByText("Allowed").length).toBeGreaterThan(0));
    vi.unstubAllGlobals();
  });

  it("skips, is remembered, and does not redirect again", async () => {
    const user = userEvent.setup();
    mount("/tasks");
    await screen.findByRole("heading", { level: 1, name: "Welcome to Time Manger" });
    await user.click(screen.getByRole("button", { name: "Skip setup" }));
    expect(await screen.findByText("dashboard")).toBeInTheDocument();
    expect(loadState()?.status).toBe("skipped");
  });

  it("resumes at the saved step and can go back", async () => {
    window.localStorage.setItem(ONBOARDING_KEY, JSON.stringify({ status: "in_progress", step: 2, ai: "none" }));
    const user = userEvent.setup();
    mount();
    await screen.findByRole("heading", { level: 1, name: "Language and theme" });
    await user.click(screen.getByRole("button", { name: "Back" }));
    await screen.findByRole("heading", { level: 1, name: "About you" });
  });

  it("re-opened after skipping starts again at the welcome step", async () => {
    window.localStorage.setItem(ONBOARDING_KEY, JSON.stringify({ status: "skipped", step: 3, ai: "none" }));
    mount();
    expect(await screen.findByRole("heading", { level: 1, name: "Welcome to Time Manger" })).toBeInTheDocument();
  });
});
