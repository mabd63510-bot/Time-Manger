"""Per-call AI metrics (R-148). The sink is an interface; the coordinator persists to SQLite."""

from __future__ import annotations

import threading
from collections import deque
from collections.abc import Iterator
from dataclasses import asdict, dataclass
from datetime import UTC, datetime
from typing import Any, Protocol

from app.ai.types import AIError, ChatResult, ErrorKind, Message, StreamEvent, ToolDef, Usage


@dataclass(frozen=True)
class AIMetric:
    provider: str
    model: str
    operation: str  # chat | stream | extraction | embed | health ...
    prompt_tokens: int
    completion_tokens: int
    latency_ms: float
    ttft_ms: float | None
    error_kind: str | None
    at: str  # ISO 8601 UTC

    def as_dict(self) -> dict[str, Any]:
        return asdict(self)


class MetricsSink(Protocol):
    def record(self, metric: AIMetric) -> None: ...


class InMemoryMetricsSink:
    """Bounded ring buffer. Thread-safe. Contains no prompt or response text."""

    def __init__(self, maxlen: int = 1000) -> None:
        self._items: deque[AIMetric] = deque(maxlen=maxlen)
        self._lock = threading.Lock()

    def record(self, metric: AIMetric) -> None:
        with self._lock:
            self._items.append(metric)

    def recent(self, limit: int = 100) -> list[AIMetric]:
        with self._lock:
            return list(self._items)[-limit:][::-1]

    def summary(self) -> dict[str, Any]:
        with self._lock:
            items = list(self._items)
        errors = [m for m in items if m.error_kind]
        return {
            "calls": len(items),
            "errors": len(errors),
            "prompt_tokens": sum(m.prompt_tokens for m in items),
            "completion_tokens": sum(m.completion_tokens for m in items),
            "avg_latency_ms": (sum(m.latency_ms for m in items) / len(items)) if items else 0.0,
        }


def now_iso() -> str:
    return datetime.now(UTC).isoformat().replace("+00:00", "Z")


class MeteredProvider:
    """Wraps any provider and records one AIMetric per call (including failures)."""

    def __init__(self, inner: Any, sink: MetricsSink) -> None:
        self._inner = inner
        self._sink = sink
        self.name = inner.name
        self.capabilities = inner.capabilities

    def __getattr__(self, item: str) -> Any:  # health, list_models, ...
        return getattr(self._inner, item)

    def _rec(
        self,
        model: str,
        operation: str,
        usage: Usage,
        latency_ms: float,
        ttft: float | None,
        err: str | None,
    ) -> None:
        self._sink.record(
            AIMetric(
                self.name,
                model,
                operation,
                usage.prompt_tokens,
                usage.completion_tokens,
                round(latency_ms, 1),
                None if ttft is None else round(ttft, 1),
                err,
                now_iso(),
            )
        )

    def chat(
        self,
        messages: list[Message],
        *,
        model: str | None = None,
        tools: list[ToolDef] | None = None,
        response_schema: dict[str, Any] | None = None,
        operation: str = "chat",
        temperature: float | None = None,
    ) -> ChatResult:
        import time

        t0 = time.perf_counter()
        try:
            res = self._inner.chat(
                messages,
                model=model,
                tools=tools,
                response_schema=response_schema,
                operation=operation,
                temperature=temperature,
            )
        except AIError as exc:
            self._rec(
                model or "", operation, Usage(), (time.perf_counter() - t0) * 1000, None, exc.kind
            )
            raise
        self._rec(res.model or model or "", operation, res.usage, res.latency_ms, res.ttft_ms, None)
        return res

    def stream_chat(
        self,
        messages: list[Message],
        *,
        model: str | None = None,
        tools: list[ToolDef] | None = None,
        operation: str = "stream",
        temperature: float | None = None,
    ) -> Iterator[StreamEvent]:
        import time

        t0 = time.perf_counter()
        recorded = False
        try:
            for ev in self._inner.stream_chat(
                messages, model=model, tools=tools, operation=operation, temperature=temperature
            ):
                if ev.kind == "done" and ev.result is not None:
                    r = ev.result
                    self._rec(
                        r.model or model or "", operation, r.usage, r.latency_ms, r.ttft_ms, None
                    )
                    recorded = True
                yield ev
        except AIError as exc:
            self._rec(
                model or "", operation, Usage(), (time.perf_counter() - t0) * 1000, None, exc.kind
            )
            recorded = True
            raise
        finally:
            if not recorded:  # consumer closed the stream early
                self._rec(
                    model or "",
                    operation,
                    Usage(),
                    (time.perf_counter() - t0) * 1000,
                    None,
                    "aborted",
                )

    def embed(
        self, texts: list[str], *, model: str | None = None, operation: str = "embed"
    ) -> list[list[float]]:
        import time

        t0 = time.perf_counter()
        try:
            out = self._inner.embed(texts, model=model, operation=operation)
        except AIError as exc:
            self._rec(
                model or "", operation, Usage(), (time.perf_counter() - t0) * 1000, None, exc.kind
            )
            raise
        self._rec(
            model or "",
            operation,
            Usage(prompt_tokens=sum(len(t) // 3 + 1 for t in texts)),
            (time.perf_counter() - t0) * 1000,
            None,
            None,
        )
        return out


__all__ = [
    "AIMetric",
    "ErrorKind",
    "InMemoryMetricsSink",
    "MeteredProvider",
    "MetricsSink",
    "now_iso",
]
