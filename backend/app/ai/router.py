"""FastAPI router for ASTA: chat (SSE), pending confirmations, provider status, memory.

Mounted by the coordinator under the authenticated ``/api/v1`` prefix, so the app's token and
host guards apply to every route here (this router adds no auth of its own).
"""

from __future__ import annotations

import contextlib
import json
from collections.abc import Callable, Iterator
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any, Literal

from fastapi import APIRouter, Query
from fastapi.responses import JSONResponse, PlainTextResponse, StreamingResponse
from pydantic import BaseModel, Field, field_validator

from app.ai.config import AIConfig
from app.ai.conversations import ConversationStore
from app.ai.memory import MemoryStore
from app.ai.metrics import InMemoryMetricsSink, MeteredProvider, MetricsSink
from app.ai.orchestrator import ChatTurn, Orchestrator
from app.ai.prompts import ImportedText
from app.ai.providers import AIProvider, create_provider
from app.ai.services import AstaServices
from app.ai.tools import (
    InMemoryPendingStore,
    PendingStore,
    ToolExecutor,
    ToolRegistry,
    build_default_registry,
    to_jsonable,
)
from app.ai.types import AIError


class HistoryItem(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(max_length=4000)


class ImportedItem(BaseModel):
    source: str = Field(default="import", max_length=60)
    title: str = Field(default="", max_length=200)
    text: str = Field(max_length=12000)


class ChatBody(BaseModel):
    conversation_id: str | None = Field(default=None, max_length=64)
    message: str = Field(min_length=1, max_length=8000)
    history: list[HistoryItem] = Field(default_factory=list, max_length=20)
    imported: list[ImportedItem] = Field(default_factory=list, max_length=5)


class MemoryPatch(BaseModel):
    text: str | None = Field(default=None, min_length=1, max_length=2000)
    metadata: dict[str, Any] | None = None

    @field_validator("metadata")
    @classmethod
    def _small(cls, v: dict[str, Any] | None) -> dict[str, Any] | None:
        if v is not None and len(json.dumps(v).encode()) > 4096:
            raise ValueError("metadata must be at most 4096 bytes")
        return v


@dataclass
class AIRuntime:
    router: APIRouter
    provider: AIProvider
    sink: MetricsSink
    executor: ToolExecutor
    orchestrator: Orchestrator


def _err(status: int, code: str, message: str) -> JSONResponse:
    return JSONResponse({"error": {"code": code, "message": message}}, status_code=status)


def _sse(event: dict[str, Any]) -> str:
    return f"event: {event['type']}\ndata: {json.dumps(event, ensure_ascii=False)}\n\n"


def build_ai(
    services: AstaServices,
    *,
    config: AIConfig | None = None,
    provider: AIProvider | None = None,
    sink: MetricsSink | None = None,
    pending: PendingStore | None = None,
    conversations: ConversationStore | None = None,
    registry: ToolRegistry | None = None,
    memory_store: MemoryStore | None = None,
    now_fn: Callable[[], datetime] = lambda: datetime.now(UTC),
    timezone_fn: Callable[[], str] = lambda: "UTC",
) -> AIRuntime:
    config = config or AIConfig.from_env()
    sink = sink or InMemoryMetricsSink()
    base = provider or create_provider(config)
    metered = MeteredProvider(base, sink)
    executor = ToolExecutor(
        registry or build_default_registry(), services, pending or InMemoryPendingStore()
    )
    orch = Orchestrator(
        metered,  # type: ignore[arg-type]
        executor,
        config,
        now_fn=now_fn,
        timezone_fn=timezone_fn,
        conversations=conversations,
    )
    router = APIRouter(prefix="/ai", tags=["ai"])

    @router.post("/chat")
    def chat(body: ChatBody) -> StreamingResponse:
        turn = ChatTurn(
            message=body.message,
            history=[(h.role, h.content) for h in body.history],
            imported=[ImportedText(i.source, i.title, i.text) for i in body.imported],
            conversation_id=body.conversation_id,
        )

        def gen() -> Iterator[str]:
            try:
                for ev in orch.run(turn):
                    yield _sse(ev)
            except Exception:  # noqa: BLE001  (never leak internals into the stream)
                yield _sse({"type": "error", "code": "internal_error", "message": "ASTA failed."})

        return StreamingResponse(
            gen(),
            media_type="text/event-stream",
            headers={"Cache-Control": "no-store", "X-Accel-Buffering": "no"},
        )

    @router.get("/status")
    def status() -> dict[str, Any]:
        health = metered.health()
        installed = {m.name for m in health.models}
        wanted = {config.chat_model, config.extraction_model, config.embedding_model}
        return {
            "provider": metered.name,
            "enabled": metered.name != "none",
            "healthy": health.ok,
            "detail": health.detail,
            "installed_models": sorted(installed),
            "configured": {
                "chat_model": config.chat_model,
                "extraction_model": config.extraction_model,
                "embedding_model": config.embedding_model,
                "num_ctx": config.num_ctx,
                "keep_alive": config.keep_alive,
            },
            # Ollama lists an untagged model as "name:latest"; treat both spellings as installed.
            "missing_models": sorted(
                m for m in wanted if m not in installed and f"{m}:latest" not in installed
            )
            if health.ok
            else [],
            "metrics": sink.summary() if hasattr(sink, "summary") else None,
        }

    @router.get("/metrics")
    def metrics(limit: int = 100) -> dict[str, Any]:
        if not (hasattr(sink, "summary") and hasattr(sink, "recent")):
            return {"items": [], "summary": None}
        return {
            "items": [m.as_dict() for m in sink.recent(max(1, min(limit, 500)))],
            "summary": sink.summary(),
        }

    @router.get("/pending")
    def pending_list() -> dict[str, Any]:
        items = [p.public() for p in executor.pending.list()]
        return {"items": items, "total": len(items)}

    @router.post("/pending/{pending_id}/confirm")
    def confirm(
        pending_id: str, conversation_id: str | None = Query(default=None, max_length=64)
    ) -> Any:
        # A pending action bound to a conversation is confirmed only by that conversation
        # (finding 9); a mismatch looks exactly like "not found" and consumes nothing.
        outcome = executor.confirm(pending_id, conversation_id)
        if outcome is None:
            return _err(404, "not_found", "No such pending action (it may have expired).")
        body: dict[str, Any] = {"status": outcome.status, "tool": outcome.tool}
        if outcome.status == "executed":
            body["result"] = to_jsonable(outcome.result)
        else:
            body["error"] = {"code": outcome.error_code, "message": outcome.error_message}
        return body

    @router.post("/pending/{pending_id}/cancel")
    def cancel(
        pending_id: str, conversation_id: str | None = Query(default=None, max_length=64)
    ) -> Any:
        if not executor.cancel(pending_id, conversation_id):
            return _err(404, "not_found", "No such pending action (it may have expired).")
        return {"status": "canceled"}

    if memory_store is not None:
        store = memory_store

        @router.get("/memories")
        def memories(kind: str | None = None, limit: int = 100, offset: int = 0) -> dict[str, Any]:
            items = store.list(kind=kind, limit=limit, offset=offset)
            return {"items": [i.model_dump() for i in items], "total": store.count(kind=kind)}

        @router.get("/memories/export")
        def memories_export(fmt: Literal["json", "markdown"] = "json") -> PlainTextResponse:
            media = "application/json" if fmt == "json" else "text/markdown"
            return PlainTextResponse(store.export(fmt=fmt), media_type=media)

        def audit_memory(status: str, detail: dict[str, Any]) -> None:
            """Ids, kind and counts only: never memory text (finding 5)."""
            audit = getattr(services, "audit", None)
            if audit is None:
                return
            with contextlib.suppress(Exception):  # an audit hiccup must not undo the user's edit
                audit.record(
                    action=f"asta.memory.{status}",
                    tool="memory",
                    tier="user",
                    status=status,
                    detail=detail,
                    actor="user",
                )

        @router.patch("/memories/{memory_id}")
        def memory_patch(memory_id: str, body: MemoryPatch) -> Any:
            item = store.update(memory_id, text=body.text, metadata=body.metadata)
            if not item:
                return _err(404, "not_found", "No such memory.")
            fields = [f for f in ("text", "metadata") if getattr(body, f) is not None]
            audit_memory("updated", {"memory_id": memory_id, "fields": fields})
            return item.model_dump()

        @router.delete("/memories/{memory_id}")
        def memory_delete(memory_id: str, confirm: bool = False) -> Any:
            if not confirm:
                return _err(400, "confirmation_required", "Pass ?confirm=true to delete.")
            if not store.delete(memory_id):
                return _err(404, "not_found", "No such memory.")
            audit_memory("deleted", {"memory_id": memory_id})
            return {"status": "deleted"}

        @router.delete("/memories")
        def memory_delete_all(confirm: bool = False, kind: str | None = None) -> Any:
            if not confirm:
                return _err(400, "confirmation_required", "Pass ?confirm=true to delete.")
            count = store.delete_all(kind=kind)
            audit_memory("deleted_all", {"count": count, "kind": kind})
            return {"status": "deleted", "count": count}

    return AIRuntime(router, metered, sink, executor, orch)  # type: ignore[arg-type]


def build_ai_router(services: AstaServices, **kwargs: Any) -> APIRouter:
    """Convenience wrapper: ``app.include_router(build_ai_router(services), prefix="/api/v1")``."""
    return build_ai(services, **kwargs).router


__all__ = ["AIError", "AIRuntime", "build_ai", "build_ai_router"]
