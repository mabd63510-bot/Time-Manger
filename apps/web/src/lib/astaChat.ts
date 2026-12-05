import type { ChatEvent, PendingAction } from "@time-manger/contracts";

/** Reasons the backend gives for asking confirmation (machine codes, translated in the UI). */
export const REASON_IMPORTED = "derived_from_imported_content";

export type PendingState = "waiting" | "confirming" | "executed" | "canceled" | "failed";

export interface PendingCard {
  action: PendingAction;
  state: PendingState;
  /** Machine code or message of a failure (shown as text only). */
  error?: string;
}

export interface ToolNote {
  name: string;
  status: string;
  error: string | null;
}

export interface UserMessage {
  id: number;
  role: "user";
  text: string;
  /** Text came from the microphone (transcribed locally), not typed. */
  voice: boolean;
}

export interface AstaMessage {
  id: number;
  role: "asta";
  /** Model output. Always rendered as plain text. */
  text: string;
  streaming: boolean;
  tools: ToolNote[];
  pending: PendingCard[];
  error: { code: string; message: string } | null;
  tainted: boolean;
  truncated: boolean;
}

export type ChatMessage = UserMessage | AstaMessage;

export interface ChatState {
  messages: ChatMessage[];
  conversationId: string | null;
  nextId: number;
}

export const initialChat: ChatState = { messages: [], conversationId: null, nextId: 1 };

export function addUserMessage(state: ChatState, text: string, voice: boolean): ChatState {
  const user: UserMessage = { id: state.nextId, role: "user", text, voice };
  const asta: AstaMessage = {
    id: state.nextId + 1,
    role: "asta",
    text: "",
    streaming: true,
    tools: [],
    pending: [],
    error: null,
    tainted: false,
    truncated: false,
  };
  return { ...state, messages: [...state.messages, user, asta], nextId: state.nextId + 2 };
}

function updateLastAsta(state: ChatState, fn: (m: AstaMessage) => AstaMessage): ChatState {
  const idx = state.messages.findLastIndex((m) => m.role === "asta");
  if (idx === -1) return state;
  const messages = state.messages.slice();
  messages[idx] = fn(messages[idx] as AstaMessage);
  return { ...state, messages };
}

/** Fold one server event into the state. Pure, so the streaming behaviour is unit-testable. */
export function applyEvent(state: ChatState, ev: ChatEvent): ChatState {
  switch (ev.type) {
    case "delta":
      return updateLastAsta(state, (m) => ({ ...m, text: m.text + ev.text }));
    case "tool":
      return updateLastAsta(state, (m) => ({ ...m, tools: [...m.tools, { name: ev.name, status: ev.status, error: ev.error }] }));
    case "pending_confirmation":
      return updateLastAsta(state, (m) =>
        m.pending.some((p) => p.action.id === ev.pending.id)
          ? m
          : { ...m, pending: [...m.pending, { action: ev.pending, state: "waiting" }] },
      );
    case "error":
      return {
        ...updateLastAsta(state, (m) => ({ ...m, streaming: false, error: { code: ev.code, message: ev.message } })),
        conversationId: ev.conversation_id ?? state.conversationId,
      };
    case "done":
      return {
        ...updateLastAsta(state, (m) => ({
          ...m,
          streaming: false,
          // The final content is authoritative (it also covers a turn that only prepared a confirmation).
          text: ev.content || m.text,
          tainted: ev.tainted,
          truncated: ev.truncated,
        })),
        conversationId: ev.conversation_id ?? state.conversationId,
      };
    default:
      return state;
  }
}

/** The stream ended or failed without a terminal event. */
export function finishStream(state: ChatState, failure?: { code: string; message: string }): ChatState {
  return updateLastAsta(state, (m) => ({
    ...m,
    streaming: false,
    error: m.error ?? failure ?? null,
  }));
}

export function setPendingState(state: ChatState, id: string, next: PendingState, error?: string): ChatState {
  return {
    ...state,
    messages: state.messages.map((m) =>
      m.role === "asta" && m.pending.some((p) => p.action.id === id)
        ? {
            ...m,
            pending: m.pending.map((p) => {
              if (p.action.id !== id) return p;
              const { error: _drop, ...rest } = p;
              void _drop;
              return error === undefined ? { ...rest, state: next } : { ...rest, state: next, error };
            }),
          }
        : m,
    ),
  };
}

export type AiAvailability = "loading" | "off" | "unavailable" | "ready" | "error";

/** Derive the panel state from GET /ai/status. Never "ready" unless the provider says it is healthy. */
export function availabilityOf(status: { enabled: boolean; healthy: boolean } | null, failed: boolean): AiAvailability {
  if (failed) return "error";
  if (!status) return "loading";
  if (!status.enabled) return "off";
  return status.healthy ? "ready" : "unavailable";
}
