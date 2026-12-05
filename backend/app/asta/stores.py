"""SQLite-backed stores for ASTA (pending confirmations, metrics, conversations)."""

from __future__ import annotations

import logging
import uuid
from collections.abc import Callable
from datetime import UTC, datetime, timedelta
from typing import Any

from sqlalchemy import Engine, delete, func, select
from sqlalchemy.orm import Session

from app.ai.conversations import ConversationState
from app.ai.metrics import AIMetric
from app.ai.tools import (
    ANY_CONVERSATION,
    MAX_PENDING_PER_CONVERSATION,
    PendingAction,
    PendingQueueFull,
    Tool,
    conversation_matches,
)
from app.clock import Clock
from app.db.models import AiConversation, AiMetricRow, AiPendingAction, new_id

log = logging.getLogger("time_manger")


class SqlPendingStore:
    """Pending confirmations that survive a restart and expire after ``ttl``."""

    def __init__(
        self,
        engine: Engine,
        workspace_id: Callable[[], str],
        clock: Clock,
        *,
        ttl: timedelta = timedelta(minutes=15),
        max_items: int = 50,
        max_per_conversation: int = MAX_PENDING_PER_CONVERSATION,
    ) -> None:
        self.engine, self._ws, self.clock = engine, workspace_id, clock
        self.ttl, self.max_items, self.max_conv = ttl, max_items, max_per_conversation

    @staticmethod
    def _action(r: AiPendingAction) -> PendingAction:
        reasons = tuple(r.reasons or ())
        return PendingAction(
            id=r.id,
            tool=r.tool,
            tier=r.tier,
            arguments=dict(r.arguments or {}),
            summary=r.summary,
            reason=reasons[0] if reasons else "",
            created_at=r.created_at,
            expires_at=r.expires_at,
            reasons=reasons,
            targets=tuple(r.targets or ()),
            conversation_id=r.conversation_id,
        )

    def _purge(self, s: Session, now: datetime) -> None:
        s.execute(
            delete(AiPendingAction).where(
                AiPendingAction.workspace_id == self._ws(), AiPendingAction.expires_at <= now
            )
        )

    def add(
        self,
        tool: Tool,
        arguments: dict[str, Any],
        summary: str,
        reasons: tuple[str, ...],
        *,
        conversation_id: str | None = None,
        targets: tuple[str, ...] = (),
    ) -> PendingAction:
        now = self.clock.now()
        with Session(self.engine, expire_on_commit=False) as s:
            self._purge(s, now)
            ws = self._ws()
            total = s.scalar(
                select(func.count())
                .select_from(AiPendingAction)
                .where(AiPendingAction.workspace_id == ws)
            )
            if (total or 0) >= self.max_items:
                raise PendingQueueFull
            if conversation_id is not None:
                in_conv = s.scalar(
                    select(func.count())
                    .select_from(AiPendingAction)
                    .where(
                        AiPendingAction.workspace_id == ws,
                        AiPendingAction.conversation_id == conversation_id,
                    )
                )
                if (in_conv or 0) >= self.max_conv:
                    raise PendingQueueFull
            row = AiPendingAction(
                id=new_id(),
                workspace_id=ws,
                created_at=now,
                updated_at=now,
                tool=tool.name,
                tier=tool.tier.value,
                arguments=arguments,
                summary=summary,
                reasons=list(reasons),
                targets=list(targets),
                conversation_id=conversation_id,
                expires_at=now + self.ttl,
            )
            s.add(row)
            s.commit()
            return self._action(row)

    def pop(
        self, pending_id: str, *, conversation_id: Any = ANY_CONVERSATION
    ) -> PendingAction | None:
        now = self.clock.now()
        with Session(self.engine, expire_on_commit=False) as s:
            self._purge(s, now)
            row = s.get(AiPendingAction, pending_id)
            if (
                row is None
                or row.workspace_id != self._ws()
                # bound to another conversation: not found, and not consumed (finding 9)
                or not conversation_matches(row.conversation_id, conversation_id)
            ):
                s.commit()
                return None
            action = self._action(row)
            # DELETE ... RETURNING makes a double confirm race safe: only one caller gets a row.
            gone = s.execute(
                delete(AiPendingAction)
                .where(AiPendingAction.id == pending_id)
                .returning(AiPendingAction.id)
            ).first()
            s.commit()
            return action if gone is not None else None

    def list(self) -> list[PendingAction]:
        now = self.clock.now()
        with Session(self.engine, expire_on_commit=False) as s:
            self._purge(s, now)
            s.commit()
            rows = s.scalars(
                select(AiPendingAction)
                .where(AiPendingAction.workspace_id == self._ws())
                .order_by(AiPendingAction.created_at, AiPendingAction.id)
            ).all()
            return [self._action(r) for r in rows]


class SqlMetricsSink:
    """Per-call AI metrics in SQLite (R-148): tokens, latency, time to first token, errors."""

    KEEP = 5000

    def __init__(self, engine: Engine, workspace_id: Callable[[], str], clock: Clock) -> None:
        self.engine, self._ws, self.clock = engine, workspace_id, clock
        self._since_prune = 0

    def record(self, metric: AIMetric) -> None:
        try:
            now = self.clock.now()
            with Session(self.engine, expire_on_commit=False) as s:
                s.add(
                    AiMetricRow(
                        id=new_id(),
                        workspace_id=self._ws(),
                        created_at=now,
                        updated_at=now,
                        provider=metric.provider[:30],
                        model=metric.model[:120],
                        operation=metric.operation[:40],
                        prompt_tokens=metric.prompt_tokens,
                        completion_tokens=metric.completion_tokens,
                        latency_ms=metric.latency_ms,
                        ttft_ms=metric.ttft_ms,
                        error_kind=metric.error_kind[:30] if metric.error_kind else None,
                        at=datetime.fromisoformat(metric.at.replace("Z", "+00:00")),
                    )
                )
                s.commit()
                self._since_prune += 1
                if self._since_prune >= 200:
                    self._since_prune = 0
                    self._prune(s)
        except Exception:  # noqa: BLE001  (metrics must never break an AI call)
            log.warning("Could not store an AI metric")

    def _prune(self, s: Session) -> None:
        ws = self._ws()
        keep = select(AiMetricRow.id).where(AiMetricRow.workspace_id == ws)
        keep = keep.order_by(AiMetricRow.at.desc(), AiMetricRow.id).limit(self.KEEP)
        s.execute(
            delete(AiMetricRow).where(AiMetricRow.workspace_id == ws, AiMetricRow.id.not_in(keep))
        )
        s.commit()

    def recent(self, limit: int = 100) -> list[AIMetric]:
        with Session(self.engine) as s:
            rows = s.scalars(
                select(AiMetricRow)
                .where(AiMetricRow.workspace_id == self._ws())
                .order_by(AiMetricRow.at.desc(), AiMetricRow.id)
                .limit(limit)
            ).all()
            return [
                AIMetric(
                    r.provider,
                    r.model,
                    r.operation,
                    r.prompt_tokens,
                    r.completion_tokens,
                    r.latency_ms,
                    r.ttft_ms,
                    r.error_kind,
                    r.at.astimezone(UTC).isoformat().replace("+00:00", "Z"),
                )
                for r in rows
            ]

    def summary(self) -> dict[str, Any]:
        with Session(self.engine) as s:
            ws = AiMetricRow.workspace_id == self._ws()
            calls, ptok, ctok, avg = s.execute(
                select(
                    func.count(),
                    func.coalesce(func.sum(AiMetricRow.prompt_tokens), 0),
                    func.coalesce(func.sum(AiMetricRow.completion_tokens), 0),
                    func.coalesce(func.avg(AiMetricRow.latency_ms), 0.0),
                ).where(ws)
            ).one()
            errors = s.scalar(select(func.count()).where(ws, AiMetricRow.error_kind.is_not(None)))
        return {
            "calls": calls,
            "errors": errors or 0,
            "prompt_tokens": int(ptok),
            "completion_tokens": int(ctok),
            "avg_latency_ms": float(avg),
        }


class SqlConversationStore:
    """Sticky taint per server-side conversation (the client can never clear it)."""

    RETENTION = timedelta(days=30)

    def __init__(self, engine: Engine, workspace_id: Callable[[], str], clock: Clock) -> None:
        self.engine, self._ws, self.clock = engine, workspace_id, clock

    def open(self, conversation_id: str | None, *, has_client_history: bool) -> ConversationState:
        now = self.clock.now()
        with Session(self.engine, expire_on_commit=False) as s:
            if conversation_id is not None:
                row = s.get(AiConversation, conversation_id)
                if row is not None and row.workspace_id == self._ws():
                    row.updated_at = now
                    s.commit()
                    return ConversationState(row.id, bool(row.tainted), True)
            s.execute(
                delete(AiConversation).where(
                    AiConversation.workspace_id == self._ws(),
                    AiConversation.updated_at < now - self.RETENTION,
                )
            )
            row = AiConversation(
                id=str(uuid.uuid4()),
                workspace_id=self._ws(),
                created_at=now,
                updated_at=now,
                tainted=has_client_history,  # unverifiable client history is untrusted
            )
            s.add(row)
            s.commit()
            return ConversationState(row.id, bool(row.tainted), False)

    def mark_tainted(self, conversation_id: str) -> None:
        with Session(self.engine) as s:
            row = s.get(AiConversation, conversation_id)
            if row is not None and row.workspace_id == self._ws() and not row.tainted:
                row.tainted = True
                s.commit()
