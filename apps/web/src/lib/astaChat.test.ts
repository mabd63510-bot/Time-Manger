import type { ChatEvent, PendingAction } from "@time-manger/contracts";
import { describe, expect, it } from "vitest";
import { addUserMessage, applyEvent, availabilityOf, finishStream, initialChat, setPendingState, type AstaMessage } from "./astaChat";

const pending: PendingAction = {
  id: "p1",
  tool: "create_task",
  tier: "important",
  arguments: { title: "x" },
  summary: "Create task x",
  reason: "important_change",
  reasons: ["important_change", "derived_from_imported_content"],
  from_imported_content: true,
  targets: ["x"],
  conversation_id: "c1",
  created_at: "2026-01-01T00:00:00Z",
  expires_at: "2026-01-01T00:15:00Z",
};

const run = (events: ChatEvent[]) => events.reduce(applyEvent, addUserMessage(initialChat, "hello", false));
const last = (s: ReturnType<typeof run>) => s.messages.at(-1) as AstaMessage;

describe("astaChat reducer", () => {
  it("streams deltas into one message and takes the final content and conversation id", () => {
    const s = run([
      { type: "delta", text: "Hel" },
      { type: "delta", text: "lo" },
      { type: "done", content: "Hello", usage: { prompt_tokens: 1, completion_tokens: 1 }, tool_calls: 0, pending: [], tainted: false, truncated: false, conversation_id: "c1" },
    ]);
    expect(last(s).text).toBe("Hello");
    expect(last(s).streaming).toBe(false);
    expect(s.conversationId).toBe("c1");
    expect(s.messages).toHaveLength(2);
  });

  it("records tool events and one pending confirmation (no duplicates)", () => {
    const s = run([
      { type: "tool", name: "create_task", status: "pending", error: null },
      { type: "pending_confirmation", pending },
      { type: "pending_confirmation", pending },
    ]);
    expect(last(s).tools).toEqual([{ name: "create_task", status: "pending", error: null }]);
    expect(last(s).pending).toHaveLength(1);
    expect(last(s).pending[0]!.state).toBe("waiting");
  });

  it("an error event ends streaming and keeps the code (ai_off is shown, not faked)", () => {
    const s = run([{ type: "error", code: "ai_off", message: "AI is turned off.", conversation_id: null }]);
    expect(last(s).error).toEqual({ code: "ai_off", message: "AI is turned off." });
    expect(last(s).text).toBe("");
    expect(last(s).streaming).toBe(false);
  });

  it("keeps HTML as plain text data", () => {
    const s = run([{ type: "delta", text: "<img src=x onerror=alert(1)>" }]);
    expect(last(s).text).toBe("<img src=x onerror=alert(1)>");
  });

  it("marks a stream that ended without a terminal event as failed", () => {
    const s = finishStream(run([{ type: "delta", text: "par" }]), { code: "stream_ended", message: "ended" });
    expect(last(s).streaming).toBe(false);
    expect(last(s).error?.code).toBe("stream_ended");
    expect(last(s).text).toBe("par");
  });

  it("updates one pending card state", () => {
    let s = run([{ type: "pending_confirmation", pending }]);
    s = setPendingState(s, "p1", "failed", "schedule_conflict");
    expect(last(s).pending[0]).toMatchObject({ state: "failed", error: "schedule_conflict" });
    s = setPendingState(s, "p1", "executed");
    expect(last(s).pending[0]!.error).toBeUndefined();
  });
});

describe("availabilityOf", () => {
  it("maps the status response", () => {
    expect(availabilityOf(null, false)).toBe("loading");
    expect(availabilityOf(null, true)).toBe("error");
    expect(availabilityOf({ enabled: false, healthy: false }, false)).toBe("off");
    expect(availabilityOf({ enabled: true, healthy: false }, false)).toBe("unavailable");
    expect(availabilityOf({ enabled: true, healthy: true }, false)).toBe("ready");
  });
});
