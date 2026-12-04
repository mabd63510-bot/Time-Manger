"""Provider-neutral value types for the AI layer (ADR-0004)."""

from __future__ import annotations

from dataclasses import dataclass, field
from enum import StrEnum
from typing import Any, Literal

Role = Literal["system", "user", "assistant", "tool"]


class Capability(StrEnum):
    CHAT = "chat"
    STREAM = "stream"
    TOOLS = "tools"
    JSON_SCHEMA = "json_schema"
    EMBEDDINGS = "embeddings"


class ErrorKind(StrEnum):
    AI_OFF = "ai_off"
    UNAVAILABLE = "unavailable"
    TIMEOUT = "timeout"
    MODEL_MISSING = "model_missing"
    BAD_RESPONSE = "bad_response"
    REFUSED_URL = "refused_url"
    INVALID_OUTPUT = "invalid_output"
    UNSUPPORTED = "unsupported"


class AIError(Exception):
    """Any AI-layer failure. ``kind`` is stable and safe to show; ``message`` has no user text."""

    def __init__(self, kind: ErrorKind, message: str) -> None:
        super().__init__(message)
        self.kind = kind
        self.message = message


@dataclass(frozen=True)
class ToolCall:
    name: str
    arguments: dict[str, Any]
    id: str = ""


@dataclass(frozen=True)
class Message:
    role: Role
    content: str = ""
    tool_calls: tuple[ToolCall, ...] = ()
    name: str | None = None  # tool name for role == "tool"


@dataclass(frozen=True)
class ToolDef:
    """What the model sees: name, description and a JSON schema of the arguments."""

    name: str
    description: str
    parameters: dict[str, Any]


@dataclass(frozen=True)
class Usage:
    prompt_tokens: int = 0
    completion_tokens: int = 0


@dataclass(frozen=True)
class ChatResult:
    content: str
    tool_calls: tuple[ToolCall, ...] = ()
    usage: Usage = field(default_factory=Usage)
    model: str = ""
    latency_ms: float = 0.0
    ttft_ms: float | None = None
    done_reason: str | None = None


@dataclass(frozen=True)
class StreamEvent:
    kind: Literal["delta", "tool_call", "done"]
    text: str = ""
    tool_call: ToolCall | None = None
    result: ChatResult | None = None


@dataclass(frozen=True)
class ModelInfo:
    name: str
    size_bytes: int = 0


@dataclass(frozen=True)
class ProviderHealth:
    provider: str
    ok: bool
    detail: str
    models: tuple[ModelInfo, ...] = ()
