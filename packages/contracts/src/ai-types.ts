// Types for ASTA routes that return plain JSON objects (no Pydantic response model, so they are not in
// openapi.json and cannot be generated). Keep in sync with backend/API.md ("ASTA and voice") until the
// backend declares response models; then delete this file and use the generated types.

export interface AiStatus {
  provider: string;
  enabled: boolean;
  healthy: boolean;
  detail: string;
  installed_models: string[];
  missing_models: string[];
  configured: {
    chat_model: string;
    extraction_model: string;
    embedding_model: string;
    num_ctx: number;
    keep_alive: string | number | null;
  };
  metrics: Record<string, unknown> | null;
}

export interface PendingAction {
  id: string;
  tool: string;
  tier: string;
  arguments: Record<string, unknown>;
  summary: string;
  reason: string;
  reasons: string[];
  from_imported_content: boolean;
  targets: string[];
  conversation_id: string | null;
  created_at: string;
  expires_at: string;
}

export interface PendingList {
  items: PendingAction[];
  total: number;
}

export type PendingOutcome =
  | { status: "executed"; tool: string; result?: unknown }
  | { status: "error"; tool: string; error: { code: string | null; message: string | null } };

export type ChatEvent =
  | { type: "delta"; text: string }
  | { type: "tool"; name: string; status: string; error: string | null }
  | { type: "pending_confirmation"; pending: PendingAction }
  | { type: "error"; code: string; message: string; conversation_id?: string | null }
  | {
      type: "done";
      content: string;
      usage: { prompt_tokens: number; completion_tokens: number };
      tool_calls: number;
      pending: string[];
      tainted: boolean;
      truncated: boolean;
      conversation_id: string | null;
    };

export type MemoryOrigin = "user" | "asta" | "imported";

export interface AiMemory {
  id: string;
  kind: string;
  text: string;
  source: string | null;
  origin: MemoryOrigin;
  metadata: Record<string, unknown>;
  created_at: string;
  updated_at: string;
  has_embedding: boolean;
}

export interface AiMemoryList {
  items: AiMemory[];
  total: number;
}
