"""AI extraction into the AI Inbox (R-098, R-130, R-131, R-134).

The text of an import job is untrusted data. The model proposes items with evidence quotes;
``app.ai.extraction`` verifies every quote and date deterministically, and this service turns the
survivors into ``pending_review`` inbox items. Nothing is ever approved here: approval is the
user's, through ``InboxService.approve``, which re-validates the payload.
"""

from __future__ import annotations

import logging
import re
import threading
import time as _time
from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import UTC, date, datetime, time, timedelta
from difflib import SequenceMatcher
from typing import Any

from pydantic import ValidationError
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.ai.config import AIConfig
from app.ai.extraction import MAX_SOURCE_CHARS, Proposal, SourceMeta, extract_proposals, norm
from app.ai.providers import AIProvider
from app.db.models import Document, ImportJob, InboxItem, SourceItem
from app.domain.enums import Actor
from app.errors import AppError, Conflict, NotFound
from app.ingestion.base import sha256_hex
from app.ingestion.payloads import EventPayload, NotePayload, TaskPayload, UnclassifiedPayload
from app.services.base import BaseService, Ctx, snapshot
from app.services.links import LinkService

log = logging.getLogger("time_manger")
CHUNK_OVERLAP = 300
SIMILAR = 0.85
MAX_JOB_CHUNKS = 40  # model calls for one job, however many items it holds
MAX_JOB_SECONDS = 900.0  # wall-clock deadline for one job


class AIUnavailable(AppError):
    status_code = 503
    code = "ai_unavailable"


class AIOff(AppError):
    status_code = 409
    code = "ai_off"


@dataclass
class ExtractionSummary:
    job_id: str
    items_processed: int = 0
    chunks: int = 0
    proposals_created: int = 0
    duplicates: int = 0
    irrelevant: int = 0
    dropped: int = 0
    errors: int = 0
    truncated: bool = False
    model: str = ""
    warnings: dict[str, int] = field(default_factory=dict)


def chunk_text(text: str, size: int = MAX_SOURCE_CHARS, overlap: int = CHUNK_OVERLAP) -> list[str]:
    """Split on line breaks near ``size`` characters; chunks overlap a little so an item that
    straddles a boundary is seen whole at least once. Pure; concatenation covers the text."""
    if len(text) <= size:
        return [text]
    out: list[str] = []
    pos = 0
    while pos < len(text):
        end = min(pos + size, len(text))
        if end < len(text):
            cut = text.rfind("\n", pos + size // 2, end)
            end = cut + 1 if cut > 0 else end
        out.append(text[pos:end])
        if end >= len(text):
            break
        pos = max(end - overlap, pos + 1)
    return out


_FILLER = frozenset(
    [
        "a",
        "an",
        "the",
        "to",
        "of",
        "for",
        "on",
        "in",
        "at",
        "by",
        "and",
        "or",
        "is",
        "are",
        "be",
        "we",
        "i",
        "you",
        "my",
        "our",
        "need",
        "needs",
        "will",
        "should",
        "must",
        "please",
        "before",
        "until",
        "due",
    ]
)


def _words(text: str) -> set[str]:
    """Content words, a trailing plural "s" dropped ("reports" == "report")."""
    out = set()
    for w in re.findall(r"[^\W\d_]+", text.lower()):
        if w in _FILLER or len(w) < 2:
            continue
        out.add(w[:-1] if len(w) > 3 and w.endswith("s") else w)
    return out


def _similar(a: str, b: str) -> bool:
    """Same item? The import's quick reader keeps the whole line ("We need to finish the user
    survey report before 10 March") and the model a short title ("Finish user survey report"):
    when every content word of the shorter title is in the other (at least two), it is the same."""
    a, b = norm(a), norm(b)
    if not a or not b:
        return False
    if a == b or a in b or b in a or SequenceMatcher(None, a, b).ratio() >= SIMILAR:
        return True
    wa, wb = _words(a), _words(b)
    short, long_ = (wa, wb) if len(wa) <= len(wb) else (wb, wa)
    return len(short) >= 2 and short <= long_


class InboxAIService(BaseService):
    def __init__(
        self,
        ctx: Ctx,
        provider: AIProvider,
        config: AIConfig,
        *,
        max_chunks: int = 6,
        max_job_chunks: int = MAX_JOB_CHUNKS,
        max_job_seconds: float = MAX_JOB_SECONDS,
        monotonic: Callable[[], float] = _time.monotonic,
        lock: threading.Lock | None = None,
    ) -> None:
        super().__init__(ctx)
        ctx.actor = Actor.ASTA  # proposals made by the assistant are attributed to it
        self.provider, self.config, self.max_chunks = provider, config, max_chunks
        self.max_job_chunks, self.max_job_seconds = max_job_chunks, max_job_seconds
        self.monotonic = monotonic
        self.lock = lock  # taken and released by the worker itself (finding 2)

    # ---- entry point ---------------------------------------------------------------------
    def extract_job(self, job_id: str, *, force: bool = False) -> ExtractionSummary:
        """Extract proposals for one job. Items already ``ai_extracted`` are skipped unless
        ``force``; the whole job is capped by ``max_job_chunks`` and ``max_job_seconds``
        (``truncated`` is set when either cap stops it). If a ``lock`` was given, the worker
        holds it for exactly the duration of the work."""
        if self.lock is not None and not self.lock.acquire(blocking=False):
            raise Conflict("An extraction is already running.", code="extraction_in_progress")
        try:
            return self._extract_job(job_id, force)
        finally:
            if self.lock is not None:
                self.lock.release()

    def _extract_job(self, job_id: str, force: bool) -> ExtractionSummary:
        if self.provider.name == "none":
            raise AIOff("AI is turned off. Turn it on in Settings to extract with ASTA.")
        job = self.get_scoped(ImportJob, job_id)
        if job is None:
            raise NotFound("Import job not found")
        if job.status == "processing":
            raise Conflict("The import is still running.", code="import_not_finished")
        out = ExtractionSummary(job_id=job.id, model=self.config.extraction_model)
        today = self.ctx.now.astimezone(self.user_zone()).date()
        sources = list(
            self.s.scalars(
                select(SourceItem)
                .where(
                    SourceItem.workspace_id == self.ctx.workspace_id, SourceItem.job_id == job.id
                )
                .order_by(SourceItem.imported_at, SourceItem.id)
            )
        )
        attempted = 0
        deadline = self.monotonic() + self.max_job_seconds
        stop = False
        for si in sources:
            if stop:
                break
            if si.processing_status == "ai_extracted" and not force:
                continue  # a re-run must not repeat finished work
            text, doc_id = self._text_of(si)
            if not text.strip():
                continue  # calendar items and empty text have nothing to extract
            out.items_processed += 1
            chunks = chunk_text(text)
            if len(chunks) > self.max_chunks:
                chunks, out.truncated = chunks[: self.max_chunks], True
            existing = self._existing(si.id)
            for idx, chunk in enumerate(chunks):
                if out.chunks >= self.max_job_chunks or self.monotonic() > deadline:
                    out.truncated = stop = True
                    break
                attempted += 1
                out.chunks += 1
                res = extract_proposals(
                    self.provider,
                    chunk,
                    SourceMeta(source_type=si.adapter, title=si.title[:200]),
                    model=self.config.extraction_model,
                    reference_date=today,
                )
                if res.status == "ai_off":
                    raise AIOff("AI is turned off.")
                if res.status != "ok":
                    out.errors += 1
                    continue
                out.dropped += res.dropped
                for p in res.proposals:
                    self._add(si, doc_id, p, idx, today, existing, out)
            if not stop:  # a cut-short item stays unmarked so a later run can finish it
                si.processing_status = "ai_extracted"
            self.s.commit()
        if attempted and out.errors == attempted:
            raise AIUnavailable("ASTA could not read the text (is the local model running?).")
        return out

    # ---- helpers -------------------------------------------------------------------------
    def _text_of(self, si: SourceItem) -> tuple[str, str | None]:
        doc = self.s.scalar(select(Document).where(Document.source_item_id == si.id))
        if doc is not None:
            return doc.extracted_text, doc.id
        return si.text, None

    def _existing(self, source_item_id: str) -> list[tuple[str, str, str | None]]:
        rows = self.s.scalars(select(InboxItem).where(InboxItem.source_item_id == source_item_id))
        out = []
        for r in rows:
            p = r.proposed_payload or {}
            when = (
                p.get("deadline_date") or str(p.get("deadline_at") or p.get("start_at") or "")[:10]
            )
            out.append((r.classification, str(p.get("title") or ""), when or None))
        return out

    def _local(self, iso: str) -> tuple[datetime, bool]:
        """(UTC datetime, has_time) for ``YYYY-MM-DD`` or ``YYYY-MM-DDTHH:MM`` in the user zone."""
        if "T" in iso:
            naive = datetime.fromisoformat(iso).replace(tzinfo=None)
            return naive.replace(tzinfo=self.user_zone()).astimezone(UTC), True
        d = date.fromisoformat(iso[:10])
        return datetime.combine(d, time(0, 0), tzinfo=self.user_zone()).astimezone(UTC), False

    def _entry(self, p: Proposal) -> tuple[str, dict[str, Any], list[str], str | None] | None:
        """(classification, validated payload, extra warnings, date key) or None to skip."""
        warns: list[str] = []
        title = p.title.strip()[:200]
        if p.kind == "irrelevant":
            return None
        try:
            if p.kind in ("task", "assignment"):
                data: dict[str, Any] = {
                    "title": title,
                    "description": (p.description or "")[:10000],
                }
                when = None
                if p.deadline_at:
                    dt, has_time = self._local(p.deadline_at)
                    if has_time:
                        data["deadline_at"] = dt
                    else:
                        data["deadline_date"] = date.fromisoformat(p.deadline_at[:10])
                    when = p.deadline_at[:10]
                model = TaskPayload.model_validate(data)
                return "task", model.model_dump(mode="json", exclude_none=True), warns, when
            if p.kind == "calendar_event" and p.start_at:
                start, has_time = self._local(p.start_at)
                if has_time:
                    if p.end_at:
                        end = self._local(p.end_at)[0]
                    else:
                        end = start + timedelta(minutes=60)
                        warns.append("End time was not stated; 60 minutes were assumed")
                    all_day = False
                else:
                    end, all_day = start + timedelta(days=1), True
                model = EventPayload.model_validate(
                    {
                        "title": title,
                        "description": (p.description or "")[:10000],
                        "start_at": start,
                        "end_at": end,
                        "all_day": all_day,
                    }
                )
                return (
                    "event",
                    model.model_dump(mode="json", exclude_none=True),
                    warns,
                    p.start_at[:10],
                )
            if p.kind in ("note", "useful_knowledge"):
                body = (p.description or p.evidence)[:200_000]
                model = NotePayload.model_validate({"title": title, "body": body})
                return "note", model.model_dump(mode="json", exclude_none=True), warns, None
        except (ValidationError, ValueError):
            warns.append("The proposal could not be validated; please classify it yourself")
        # reminders, events without a usable date and invalid proposals: the user decides
        when_key = (p.remind_at or p.start_at or p.deadline_at or "")[:10] or None
        payload = UnclassifiedPayload(title=title or None).model_dump(
            mode="json", exclude_none=True
        )
        return "unclassified", payload, warns, when_key

    def _add(
        self,
        si: SourceItem,
        doc_id: str | None,
        p: Proposal,
        chunk: int,
        today: date,
        existing: list[tuple[str, str, str | None]],
        out: ExtractionSummary,
    ) -> None:
        entry = self._entry(p)
        if entry is None:
            out.irrelevant += 1
            return
        kind, payload, warns, when = entry
        title = str(payload.get("title") or "")
        for ek, et, ew in existing:
            same_when = ew == when or ew is None or when is None
            if ek == kind and same_when and _similar(et, title):
                out.duplicates += 1
                return
        key = sha256_hex(f"ai:{si.content_hash}:{kind}:{norm(title)}:{when or ''}")
        evidence = {
            "rule": "ai_extraction",
            "quote": p.evidence,
            "model_kind": p.kind,
            "date_text": p.date_text,
            "date_status": p.date_status,
            "needs_review": p.needs_review or bool(warns),
            "warnings": [*p.warnings, *warns][:10],
            "model": self.config.extraction_model,
            "chunk": chunk,
            "reference_date": today.isoformat(),
        }
        LinkService(self.ctx).suggest_into(kind, payload, evidence)
        row = self.add(
            InboxItem,
            source_item_id=si.id,
            document_id=doc_id,
            classification=kind,
            proposed_payload=payload,
            evidence=evidence,
            confidence=p.confidence,
            status="pending_review",  # never auto-approved
            dedupe_key=key,
        )
        try:
            self.s.flush()
            self.record("create", "inbox_item", row.id, None, snapshot(row))
            self.s.commit()
        except IntegrityError:  # same proposal already stored (a re-run): a duplicate
            self.s.rollback()
            out.duplicates += 1
            return
        existing.append((kind, title, when))
        out.proposals_created += 1


def run_auto_extract(state: Any, provider: AIProvider, config: AIConfig, job_id: str) -> None:
    """Background run after an import (``TM_AI_AUTO_EXTRACT``); never raises."""
    runtime = state.asta
    try:
        with Session(state.engine, expire_on_commit=False) as s:
            ctx = Ctx(s, state.workspace_id, state.clock)
            InboxAIService(
                ctx,
                provider,
                config,
                max_chunks=state.settings.ai_extract_max_chunks,
                lock=runtime.extract_lock,  # one extraction at a time; Conflict if busy
            ).extract_job(job_id)
    except Exception as exc:  # noqa: BLE001  (background work reports nothing to the user)
        log.warning("Automatic extraction failed: %s", type(exc).__name__)
