import { ApiError, api, type AiStatus, type ChatEvent, type PendingAction } from "@time-manger/contracts";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "../../i18n";
import { Asta } from "./Asta";

const status = (over: Partial<AiStatus> = {}): AiStatus => ({
  provider: "none",
  enabled: false,
  healthy: false,
  detail: "AI is turned off.",
  installed_models: [],
  missing_models: [],
  configured: { chat_model: "m", extraction_model: "m", embedding_model: "e", num_ctx: 8192, keep_alive: null },
  metrics: null,
  ...over,
});

const pending: PendingAction = {
  id: "p1",
  tool: "create_task",
  tier: "important",
  arguments: { title: "Read chapter 3" },
  summary: "Create task “Read chapter 3”",
  reason: "important_change",
  reasons: ["important_change", "derived_from_imported_content"],
  from_imported_content: true,
  targets: ["Read chapter 3"],
  conversation_id: "conv-1",
  created_at: "2026-01-01T00:00:00Z",
  expires_at: "2026-01-01T00:15:00Z",
};

async function* events(list: ChatEvent[]): AsyncGenerator<ChatEvent> {
  for (const e of list) yield e;
}

function mount() {
  return render(
    <MemoryRouter>
      <Asta />
    </MemoryRouter>,
  );
}

const done = (content: string): ChatEvent => ({
  type: "done",
  content,
  usage: { prompt_tokens: 1, completion_tokens: 1 },
  tool_calls: 0,
  pending: [],
  tainted: false,
  truncated: false,
  conversation_id: "conv-1",
});

beforeEach(() => {
  vi.spyOn(api.ai, "speech").mockResolvedValue({ stt: { available: false, provider: "none" }, tts: { provider: "client" } });
});
afterEach(() => vi.restoreAllMocks());

describe("ASTA panel", () => {
  it("shows the AI-off state from /ai/status, disables the composer and never calls chat", async () => {
    vi.spyOn(api.ai, "status").mockResolvedValue(status());
    const chat = vi.spyOn(api.ai, "chat");
    const user = userEvent.setup();
    mount();
    const button = screen.getByRole("button", { name: "Open ASTA assistant" });
    await user.click(button);
    const dialog = screen.getByRole("dialog");
    await waitFor(() => expect(dialog).toHaveTextContent("AI is off"));
    expect(screen.getByLabelText("Message ASTA")).toBeDisabled();
    expect(screen.getByRole("button", { name: "Send" })).toBeDisabled();
    expect(screen.getByTestId("ai-notice")).toHaveTextContent("no answers are made up");
    expect(chat).not.toHaveBeenCalled();

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(button).toHaveFocus();
  });

  it("says unavailable when a provider is configured but unhealthy", async () => {
    vi.spyOn(api.ai, "status").mockResolvedValue(status({ provider: "ollama", enabled: true, healthy: false, detail: "connection refused" }));
    const user = userEvent.setup();
    mount();
    await user.click(screen.getByRole("button", { name: "Open ASTA assistant" }));
    await waitFor(() => expect(screen.getByTestId("asta-state")).toHaveAttribute("data-availability", "unavailable"));
    expect(screen.getByTestId("ai-notice")).toHaveTextContent("connection refused");
  });

  it("streams a reply as plain text and never renders model HTML", async () => {
    vi.spyOn(api.ai, "status").mockResolvedValue(status({ provider: "ollama", enabled: true, healthy: true }));
    const chat = vi.spyOn(api.ai, "chat").mockImplementation(() =>
      events([{ type: "delta", text: "Hello <img src=x onerror=alert(1)> " }, { type: "delta", text: "there" }, done("Hello <img src=x onerror=alert(1)> there")]),
    );
    const user = userEvent.setup();
    mount();
    await user.click(screen.getByRole("button", { name: "Open ASTA assistant" }));
    await waitFor(() => expect(screen.getByLabelText("Message ASTA")).toBeEnabled());
    await user.type(screen.getByLabelText("Message ASTA"), "hi");
    await user.click(screen.getByRole("button", { name: "Send" }));
    await waitFor(() => expect(screen.getByTestId("asta-text")).toHaveTextContent("Hello <img src=x onerror=alert(1)> there"));
    expect(screen.getByTestId("asta-text").querySelector("img")).toBeNull();
    expect(chat.mock.calls[0]![0]).toMatchObject({ message: "hi", conversation_id: null });

    // The next message continues the same conversation.
    await user.type(screen.getByLabelText("Message ASTA"), "again");
    await user.click(screen.getByRole("button", { name: "Send" }));
    await waitFor(() => expect(chat).toHaveBeenCalledTimes(2));
    expect(chat.mock.calls[1]![0]).toMatchObject({ message: "again", conversation_id: "conv-1" });
  });

  it("shows a pending confirmation with the imported-content warning and confirms with the conversation id", async () => {
    vi.spyOn(api.ai, "status").mockResolvedValue(status({ provider: "ollama", enabled: true, healthy: true }));
    vi.spyOn(api.ai, "chat").mockImplementation(() =>
      events([{ type: "tool", name: "create_task", status: "pending", error: null }, { type: "pending_confirmation", pending }, done("I prepared the change.")]),
    );
    const confirm = vi.spyOn(api.ai, "confirm").mockResolvedValue({ status: "executed", tool: "create_task", result: {} });
    const user = userEvent.setup();
    mount();
    await user.click(screen.getByRole("button", { name: "Open ASTA assistant" }));
    await waitFor(() => expect(screen.getByLabelText("Message ASTA")).toBeEnabled());
    await user.type(screen.getByLabelText("Message ASTA"), "add it");
    await user.click(screen.getByRole("button", { name: "Send" }));

    const card = await screen.findByTestId("pending-card");
    expect(card).toHaveAttribute("data-state", "waiting");
    expect(within(card).getByText("Create task “Read chapter 3”")).toBeInTheDocument();
    expect(within(card).getByTestId("pending-imported-warning")).toHaveTextContent("imported content");
    expect(within(card).getByText("It changes your data.")).toBeInTheDocument();

    await user.click(within(card).getByRole("button", { name: "Yes, do it" }));
    await waitFor(() => expect(card).toHaveAttribute("data-state", "executed"));
    expect(confirm).toHaveBeenCalledWith("p1", "conv-1");
  });

  it("cancels a pending action and reports an expired one", async () => {
    vi.spyOn(api.ai, "status").mockResolvedValue(status({ provider: "ollama", enabled: true, healthy: true }));
    vi.spyOn(api.ai, "chat").mockImplementation(() => events([{ type: "pending_confirmation", pending }, done("ok")]));
    const cancel = vi.spyOn(api.ai, "cancel").mockResolvedValue({ status: "canceled" });
    const user = userEvent.setup();
    mount();
    await user.click(screen.getByRole("button", { name: "Open ASTA assistant" }));
    await waitFor(() => expect(screen.getByLabelText("Message ASTA")).toBeEnabled());
    await user.type(screen.getByLabelText("Message ASTA"), "x");
    await user.click(screen.getByRole("button", { name: "Send" }));
    const card = await screen.findByTestId("pending-card");
    await user.click(within(card).getByRole("button", { name: "Cancel action" }));
    await waitFor(() => expect(card).toHaveAttribute("data-state", "canceled"));
    expect(cancel).toHaveBeenCalledWith("p1", "conv-1");
  });

  it("shows a failed confirmation (404 means expired) without pretending it worked", async () => {
    vi.spyOn(api.ai, "status").mockResolvedValue(status({ provider: "ollama", enabled: true, healthy: true }));
    vi.spyOn(api.ai, "chat").mockImplementation(() => events([{ type: "pending_confirmation", pending }, done("ok")]));
    vi.spyOn(api.ai, "confirm").mockRejectedValue(new ApiError(404, "not_found", "No such pending action"));
    const user = userEvent.setup();
    mount();
    await user.click(screen.getByRole("button", { name: "Open ASTA assistant" }));
    await waitFor(() => expect(screen.getByLabelText("Message ASTA")).toBeEnabled());
    await user.type(screen.getByLabelText("Message ASTA"), "x");
    await user.click(screen.getByRole("button", { name: "Send" }));
    const card = await screen.findByTestId("pending-card");
    await user.click(within(card).getByRole("button", { name: "Yes, do it" }));
    await waitFor(() => expect(card).toHaveAttribute("data-state", "failed"));
    expect(card).toHaveTextContent("expired or was already handled");
  });

  it("shows an ai_off error from the stream as an error, not as an answer", async () => {
    vi.spyOn(api.ai, "status").mockResolvedValue(status({ provider: "ollama", enabled: true, healthy: true }));
    vi.spyOn(api.ai, "chat").mockImplementation(() => events([{ type: "error", code: "ai_unavailable", message: "x", conversation_id: null }]));
    const user = userEvent.setup();
    mount();
    await user.click(screen.getByRole("button", { name: "Open ASTA assistant" }));
    await waitFor(() => expect(screen.getByLabelText("Message ASTA")).toBeEnabled());
    await user.type(screen.getByLabelText("Message ASTA"), "x");
    await user.click(screen.getByRole("button", { name: "Send" }));
    expect(await screen.findByTestId("asta-error")).toHaveTextContent("could not be reached");
    expect(screen.queryByTestId("asta-text")).toBeNull();
  });

  it("disables voice input with a reason when speech-to-text is off", async () => {
    vi.spyOn(api.ai, "status").mockResolvedValue(status());
    const user = userEvent.setup();
    mount();
    await user.click(screen.getByRole("button", { name: "Open ASTA assistant" }));
    await waitFor(() => expect(screen.getByText(/Voice input is off/)).toBeInTheDocument());
    expect(screen.getByRole("button", { name: "Microphone (not available)" })).toBeDisabled();
  });

  it("keeps spoken replies off by default", async () => {
    vi.spyOn(api.ai, "status").mockResolvedValue(status());
    const user = userEvent.setup();
    mount();
    await user.click(screen.getByRole("button", { name: "Open ASTA assistant" }));
    const toggle = screen.getByRole("switch", { name: /Speak replies|not supported/ });
    expect(toggle).not.toBeChecked();
  });
});
