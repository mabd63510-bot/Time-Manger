"""Fakes for AI tests: no Ollama, no network, synthetic data only."""

from __future__ import annotations

from collections.abc import Callable, Iterator
from dataclasses import dataclass, field
from typing import Any

import pytest

from app.ai.types import (
    AIError,
    Capability,
    ChatResult,
    ErrorKind,
    Message,
    ModelInfo,
    ProviderHealth,
    StreamEvent,
    ToolCall,
    Usage,
)

Script = ChatResult | AIError | Callable[[list[Message]], ChatResult]


def reply(text: str = "", *calls: ToolCall, ptok: int = 10, ctok: int = 5) -> ChatResult:
    return ChatResult(
        content=text,
        tool_calls=tuple(calls),
        usage=Usage(ptok, ctok),
        model="fake",
        latency_ms=1.0,
        ttft_ms=0.5,
    )


class FakeProvider:
    """Replays scripted replies; records every request for assertions."""

    name = "fake"
    capabilities = frozenset(Capability)

    def __init__(self, *script: Script) -> None:
        self.script = list(script)
        self.requests: list[dict[str, Any]] = []
        self.embeddings: dict[str, list[float]] = {}

    def _next(self, messages: list[Message]) -> ChatResult:
        if not self.script:
            raise AssertionError("FakeProvider script exhausted")
        item = self.script.pop(0)
        if isinstance(item, AIError):
            raise item
        return item(messages) if callable(item) else item

    def chat(self, messages, *, model=None, tools=None, response_schema=None, **kw) -> ChatResult:
        self.requests.append(
            {"messages": list(messages), "tools": tools, "schema": response_schema, **kw}
        )
        return self._next(messages)

    def stream_chat(self, messages, *, model=None, tools=None, **kw) -> Iterator[StreamEvent]:
        self.requests.append({"messages": list(messages), "tools": tools, **kw})
        res = self._next(messages)
        if res.content:
            yield StreamEvent("delta", text=res.content)
        for c in res.tool_calls:
            yield StreamEvent("tool_call", tool_call=c)
        yield StreamEvent("done", result=res)

    def embed(self, texts, *, model=None, **kw) -> list[list[float]]:
        return [self.embeddings.get(t, [0.0, 0.0, 1.0]) for t in texts]

    def health(self) -> ProviderHealth:
        return ProviderHealth("fake", True, "ok", (ModelInfo("fake-model", 1),))

    def list_models(self) -> list[ModelInfo]:
        return [ModelInfo("fake-model", 1)]


@dataclass
class Recorder:
    calls: list[tuple[str, dict[str, Any]]] = field(default_factory=list)


class _Port:
    def __init__(self, name: str, rec: Recorder, ret: Any = None) -> None:
        self._name, self._rec, self._ret = name, rec, ret

    def __getattr__(self, method: str):
        def call(*args: Any, **kwargs: Any) -> Any:
            self._rec.calls.append((f"{self._name}.{method}", {"args": args, **kwargs}))
            if isinstance(self._ret, Exception):
                raise self._ret
            return self._ret if self._ret is not None else {"ok": True, "id": "x"}

        return call


class MemoryPortFake:
    def __init__(self, rec: Recorder, items: list[Any] | None = None) -> None:
        self.rec, self.items = rec, items or []

    def search(self, query: str, *, k: int, token_budget: int) -> list[Any]:
        self.rec.calls.append(("memory.search", {"query": query}))
        return self.items

    def add(self, **kw: Any) -> dict[str, Any]:
        self.rec.calls.append(("memory.add", kw))
        return {"id": "m1", **kw}

    def delete(self, memory_id: str) -> bool:
        self.rec.calls.append(("memory.delete", {"id": memory_id}))
        return True


class AuditFake:
    def __init__(self) -> None:
        self.records: list[dict[str, Any]] = []

    def record(self, **kw: Any) -> None:
        self.records.append(kw)


class FakeServices:
    def __init__(self, memory_items: list[Any] | None = None) -> None:
        self.rec = Recorder()
        self.tasks = _Port("tasks", self.rec)
        self.sessions = _Port("sessions", self.rec)
        self.events = _Port("events", self.rec)
        self.notes = _Port("notes", self.rec)
        self.scheduling = _Port("scheduling", self.rec, {"status": "ok", "candidates": []})
        self.memory = MemoryPortFake(self.rec, memory_items)
        self.audit = AuditFake()

    @property
    def names(self) -> list[str]:
        lookups = {"memory.search", "memory.get", "tasks.get_task", "sessions.get_session"}
        return [n for n, _ in self.rec.calls if n not in lookups]  # read-only lookups


@pytest.fixture
def services() -> FakeServices:
    return FakeServices()


TASK_ID = "11111111-1111-4111-8111-111111111111"
_ = ErrorKind
