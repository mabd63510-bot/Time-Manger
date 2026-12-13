"""Import runner: adapters in, provenance + documents + AI Inbox proposals / events out.

Imported content is data. This module stores it, indexes it for search and offers it for review;
it never executes it, follows instructions in it or creates tasks/notes without user approval
(calendar files create events directly because they are structured calendar data).
"""

import html
import logging
from collections import Counter
from collections.abc import Callable
from dataclasses import replace
from typing import Any
from urllib.parse import urlsplit

from sqlalchemy import or_, select
from sqlalchemy.exc import IntegrityError

from app.ai.speech import STTProvider, validate_wav
from app.config import Settings
from app.db.models import Document, ImportJob, InboxItem, Source, SourceItem
from app.domain.enums import Actor
from app.domain.errors import DomainError
from app.errors import AppError
from app.ingestion.base import (
    ImportedEvent,
    ImportedItem,
    ImportMeta,
    IngestError,
    Limits,
    clean_label,
    sha256_hex,
)
from app.ingestion.extract import extract_task_proposals
from app.ingestion.files import validate_upload
from app.ingestion.netfetch import fetch
from app.ingestion.registry import ADAPTERS, TEXT_ONLY, get_adapter
from app.ingestion.sandbox import ISOLATED_KINDS, check_rate, parse_isolated
from app.services.base import BaseService, Ctx, snapshot
from app.services.events import EventService
from app.services.links import LinkService
from app.services.schedule import ScheduleService

log = logging.getLogger("time_manger")
MAX_RESULT_IDS = 500


class IngestionService(BaseService):
    def __init__(self, ctx: Ctx, settings: Settings, stt: STTProvider | None = None) -> None:
        super().__init__(ctx)
        self.settings = settings
        self.stt = stt
        ctx.actor = Actor.ADAPTER  # everything created by an import is attributed to the adapter

    # ---- entry points --------------------------------------------------------------------
    def _rate_limit(self) -> None:
        check_rate(str(self.settings.db_path), self.settings.import_rate_per_minute)

    def import_text(self, kind: str, text: str, title: str | None) -> ImportJob:
        if kind not in TEXT_ONLY:
            raise IngestError("unsupported_adapter", "Unknown text adapter.", 422)
        self._rate_limit()
        return self._run(kind, text, clean_label(title or ""), len(text.encode("utf-8")))

    def import_file(self, data: bytes, filename: str) -> ImportJob:
        self._rate_limit()
        if len(data) > self.settings.max_upload_bytes:
            raise IngestError(
                "payload_too_large",
                f"The file is larger than {self.settings.max_upload_bytes} bytes.",
                413,
            )
        label = clean_label(filename)
        kind = validate_upload(data, label)
        if kind == "audio_wav":
            return self._import_audio(data, label)
        # Only an upload the user chose in the app may create calendar events without review.
        return self._run(kind, data, label, len(data), direct_events=True)

    def import_url(self, url: str) -> ImportJob:
        """Fetch one web page (SSRF-guarded) and import its readable text into the AI Inbox."""
        self._rate_limit()
        res = fetch(url, accept="text/html,application/xhtml+xml,text/plain;q=0.8")
        ctype = res.headers.get("content-type", "").split(";")[0].strip().lower()
        if ctype not in ("text/html", "application/xhtml+xml", "text/plain", ""):
            raise IngestError("fetch_content_type", "The address is not a web page or text.", 415)
        body = res.body
        if ctype == "text/plain":  # keep its line breaks: wrap as preformatted text
            safe = html.escape(body.decode("utf-8", errors="replace"))
            body = f"<html><body><pre>{safe}</pre></body></html>".encode()
        # The label is the host only: a page path (a share link) may carry a token, and the label
        # is kept in the job history and in exports. The page title becomes the item title.
        host = urlsplit(res.final_url).hostname or "web page"
        return self._run("url_page", body, host[:200], len(res.body))

    def _import_audio(self, data: bytes, label: str) -> ImportJob:
        if self.stt is None or self.stt.name == "none":
            raise IngestError("stt_off", "Speech recognition is not configured.", 409)
        st = self.settings
        validate_wav(data, max_bytes=st.stt_max_bytes, max_seconds=st.stt_max_seconds)
        transcript = self.stt.transcribe(data)
        return self._run("audio_wav", transcript, label, len(data), raw_hash=sha256_hex(data))

    def ingest_feed(
        self,
        source: Source,
        label: str,
        body: bytes,
        item_filter: Callable[[ImportedItem], str | None],
    ) -> ImportJob:
        """Import a fetched calendar feed: events become AI Inbox proposals, never events."""
        return self._run("ics_feed", body, label, len(body), source=source, item_filter=item_filter)

    def adapters(self) -> list[dict[str, Any]]:
        return [
            {
                "kind": a.kind,
                "display_name": a.display_name,
                "capabilities": sorted(a.capabilities),
                "extensions": list(a.extensions),
            }
            for a in ADAPTERS.values()
        ]

    # ---- runner --------------------------------------------------------------------------
    def _limits(self) -> Limits:
        st = self.settings
        return Limits(
            max_pages=st.import_max_pages,
            max_chars=st.import_max_chars,
            max_events=st.import_max_events,
            timeout_seconds=st.import_timeout_seconds,
        )

    def _source(self, kind: str) -> Source:
        src = self.s.scalar(
            select(Source).where(
                Source.workspace_id == self.ctx.workspace_id, Source.adapter == kind
            )
        )
        if src is None:
            src = self.add(
                Source, adapter=kind, display_name=get_adapter(kind).display_name, status="ready"
            )
            self.s.flush()
        return src

    def _run(
        self,
        kind: str,
        data: bytes | str,
        label: str,
        size: int,
        *,
        direct_events: bool = False,
        source: Source | None = None,
        raw_hash: str | None = None,
        item_filter: Callable[[ImportedItem], str | None] | None = None,
    ) -> ImportJob:
        raw_hash = raw_hash or sha256_hex(data)
        job = self.add(
            ImportJob, adapter=kind, status="processing", label=label, size_bytes=size,
            content_hash=raw_hash, warnings={}, result={}, started_at=self.ctx.now,
        )  # fmt: skip
        self.s.flush()
        self.record("create", "import_job", job.id, None, snapshot(job))
        self.s.commit()

        meta = ImportMeta(label=label, user_zone=self.user_zone().key, limits=self._limits())
        try:
            if kind in ISOLATED_KINDS:  # untrusted binary parsers run in a limited child process
                items = parse_isolated(
                    kind, data, meta, memory_mb=self.settings.import_memory_limit_mb
                )
            else:
                items = get_adapter(kind).parse(data, meta)
        except IngestError as exc:
            self._finish_failed(job, exc.code)
            exc.details = {"job_id": job.id}
            raise
        except Exception as exc:  # noqa: BLE001 - an adapter bug must not leak content
            log.error("Import adapter %s crashed: %s", kind, type(exc).__name__)
            self._finish_failed(job, "parse_failed")
            err = IngestError("parse_failed", "The file could not be read.")
            err.details = {"job_id": job.id}
            raise err from exc

        warnings: Counter[str] = Counter()
        result: dict[str, list[str]] = {"documents": [], "events": [], "inbox": []}
        total = created = duplicates = failed = 0
        source = source or self._source(kind)
        self.s.commit()
        for item in items:
            warnings.update(item.warnings)
            if item.kind == "skipped":
                continue
            skip = item_filter(item) if item_filter else None
            if skip:
                warnings[skip] += 1
                continue
            if kind == "ics_feed":
                # Dedupe is per feed: another feed with the same UID must not hide this one.
                scoped_id = f"{source.id}:{item.external_id}"[:500] if item.external_id else None
                scoped_hash = sha256_hex(f"{source.id}:{item.content_hash or raw_hash}")
                item = replace(item, external_id=scoped_id, content_hash=scoped_hash)
            total += 1
            hash_ = item.content_hash or raw_hash
            if self._is_duplicate(kind, item.external_id, hash_):
                duplicates += 1
                continue
            try:
                flag = self._store(
                    job, source, item, hash_, raw_hash, size, label, result, direct_events
                )
                created += 1
                if flag:
                    warnings[flag] += 1
            except IntegrityError:  # lost a race against the unique indexes: a duplicate
                self.s.rollback()
                duplicates += 1
            except (AppError, DomainError, ValueError) as exc:
                self.s.rollback()
                failed += 1
                warnings[f"item_failed_{getattr(exc, 'code', 'invalid')}"] += 1

        job = self.s.get(ImportJob, job.id)  # type: ignore[assignment]
        assert job is not None
        if total == 0:
            warnings["nothing_to_import"] += 1
        job.items_total, job.items_created = total, created
        job.items_duplicate, job.items_failed = duplicates, failed
        job.warnings = dict(warnings)
        job.result = {k: v[:MAX_RESULT_IDS] for k, v in result.items()}
        job.status = "failed" if total and failed == total else "partial" if failed else "completed"
        job.finished_at = self.ctx.now
        job.updated_at = self.ctx.now
        self.record("update", "import_job", job.id, None, snapshot(job))
        self.s.commit()
        return job

    def _finish_failed(self, job: ImportJob, code: str) -> None:
        job.status, job.error_code = "failed", code
        job.finished_at = job.updated_at = self.ctx.now
        self.record("update", "import_job", job.id, None, snapshot(job))
        self.s.commit()

    def _is_duplicate(self, adapter: str, external_id: str | None, content_hash: str) -> bool:
        match = SourceItem.content_hash == content_hash
        if external_id is not None:
            match = or_(match, SourceItem.external_id == external_id)
        return (
            self.s.scalar(
                select(SourceItem.id)
                .where(
                    SourceItem.workspace_id == self.ctx.workspace_id,
                    SourceItem.adapter == adapter,
                    match,
                )
                .limit(1)
            )
            is not None
        )

    def _store(
        self,
        job: ImportJob,
        source: Source,
        item: ImportedItem,
        content_hash: str,
        raw_hash: str,
        size: int,
        label: str,
        result: dict[str, list[str]],
        direct_events: bool,
    ) -> str | None:
        """Store one item; returns a warning code to count (or None)."""
        si = self.add(
            SourceItem, source_id=source.id, job_id=job.id, adapter=job.adapter, kind=item.kind,
            external_id=item.external_id, content_hash=content_hash, title=item.title[:300],
            text=item.text if item.kind == "text" else "",
            meta={"mime": item.mime, "truncated": item.truncated, "warnings": list(item.warnings)},
            original_created_at=item.original_created_at, imported_at=self.ctx.now,
            processing_status="parsed",
        )  # fmt: skip
        self.s.flush()
        self.record("create", "source_item", si.id, None, snapshot(si))

        if item.event is not None and not direct_events:
            # Not an upload the user chose in the app (a feed, a future adapter): review first.
            ev = item.event
            row = self.add(
                InboxItem, source_item_id=si.id, document_id=None, status="pending_review",
                confidence=None, classification="event",
                proposed_payload={
                    "title": ev.title[:200] or "Event", "start_at": ev.start_at.isoformat(),
                    "end_at": ev.end_at.isoformat(), "all_day": ev.all_day,
                    "location": ev.location, "is_fixed": True,
                },
                evidence={"rule": "calendar_event"},
                dedupe_key=sha256_hex(f"{job.adapter}:{content_hash}:event"),
            )  # fmt: skip
            self.s.flush()
            self.record("create", "inbox_item", row.id, None, snapshot(row))
            result["inbox"].append(row.id)
            si.processing_status = "proposed"
            if job.adapter == "ics_feed":
                self._supersede_older_proposals(si, row)
            self.s.commit()
            return "event_proposed_for_review"

        if item.event is not None:
            ev = item.event
            conflict = self._conflicts_existing(ev)
            created = EventService(self.ctx).create(
                {
                    "title": ev.title, "description": ev.description, "start_at": ev.start_at,
                    "end_at": ev.end_at, "all_day": ev.all_day, "location": ev.location,
                    "recurrence_rule": ev.recurrence_rule, "timezone": ev.timezone,
                    "is_fixed": True, "allow_conflict": True, "source_item_id": si.id,
                }
            )  # fmt: skip
            si.processing_status = "imported"
            result["events"].append(created.id)
            self.s.commit()
            return "conflicts_with_existing" if conflict else None

        doc_id: str | None = None
        if item.kind == "document":
            doc = self.add(
                Document, filename=(label or item.title)[:300], mime=item.mime, size_bytes=size,
                sha256=raw_hash, extracted_text=item.text, page_count=item.page_count,
                truncated=item.truncated, source_item_id=si.id,
            )  # fmt: skip
            self.s.flush()
            self.record("create", "document", doc.id, None, snapshot(doc))
            doc_id = doc.id
            result["documents"].append(doc.id)
        for entry in self._proposals(item, f"{job.adapter}:{content_hash}"):
            LinkService(self.ctx).suggest_into(
                entry["classification"], entry["proposed_payload"], entry.setdefault("evidence", {})
            )
            row = self.add(
                InboxItem, source_item_id=si.id, document_id=doc_id, status="pending_review",
                confidence=None, **entry,
            )  # fmt: skip
            self.s.flush()
            self.record("create", "inbox_item", row.id, None, snapshot(row))
            result["inbox"].append(row.id)
        si.processing_status = "proposed"
        self.s.commit()
        return None

    def _supersede_older_proposals(self, si: SourceItem, new_row: InboxItem) -> None:
        """A new SEQUENCE of the same UID replaces older proposals still waiting for review
        (rejected, audited), so a feed that bumps SEQUENCE cannot pile up copies in the inbox."""
        if not si.external_id or "#" not in si.external_id:
            return
        base = si.external_id.rsplit("#", 1)[0] + "#"
        older = self.s.scalars(
            select(InboxItem)
            .join(SourceItem, SourceItem.id == InboxItem.source_item_id)
            .where(
                InboxItem.workspace_id == self.ctx.workspace_id,
                InboxItem.status == "pending_review",
                InboxItem.id != new_row.id,
                SourceItem.adapter == "ics_feed",
                SourceItem.source_id == si.source_id,
                SourceItem.external_id.startswith(base, autoescape=True),
            )
        ).all()
        for row in older:
            before = snapshot(row)
            row.status, row.resolved_at, row.updated_at = "rejected", self.ctx.now, self.ctx.now
            row.evidence = {**(row.evidence or {}), "superseded_by": new_row.id}
            self.record("update", "inbox_item", row.id, before, snapshot(row))

    def _conflicts_existing(self, ev: ImportedEvent) -> bool:
        """True if a fixed, timed imported event overlaps a fixed event or a work session.

        The event is still created (the user chose this file); the overlap is reported in the job
        warnings as ``conflicts_with_existing`` so it is never silent.
        """
        if ev.all_day:
            return False
        sched = ScheduleService(self.ctx)
        zone = ev.timezone or self.user_zone().key
        cands = sched.event_candidates(ev.start_at, ev.end_at, ev.recurrence_rule, zone)
        return bool(sched.check(cands, allow_conflict=True))

    @staticmethod
    def _proposals(item: ImportedItem, content_hash: str) -> list[dict[str, Any]]:
        """Deterministic, literal-only proposals; otherwise a single unclassified entry."""
        found = extract_task_proposals(item.text)
        if found:
            return [
                {
                    "classification": "task",
                    "proposed_payload": (
                        {"title": p.title, "deadline_date": p.due.isoformat()}
                        if p.is_deadline
                        else {"title": p.title}
                    ),
                    "evidence": (
                        {"rule": "literal_date", "line": p.line}
                        if p.is_deadline
                        else {
                            "rule": "date_mentioned",
                            "line": p.line,
                            "date_mentioned": p.due.isoformat(),
                        }
                    ),
                    "dedupe_key": sha256_hex(f"{content_hash}:{p.line}:{p.title}"),
                }
                for p in found
            ]
        return [
            {
                "classification": "unclassified",
                "proposed_payload": {"title": item.title} if item.title else {},
                "evidence": {"rule": "none"},
                "dedupe_key": sha256_hex(f"{content_hash}:unclassified"),
            }
        ]

    # ---- jobs ----------------------------------------------------------------------------
    def get_job(self, job_id: str) -> ImportJob:
        job = self.get_scoped(ImportJob, job_id)
        if job is None:
            from app.errors import NotFound

            raise NotFound("Import job not found")
        return job

    def list_jobs(self, limit: int, offset: int) -> tuple[list[ImportJob], int]:
        from sqlalchemy import func

        ws = ImportJob.workspace_id == self.ctx.workspace_id
        total = self.s.scalar(select(func.count()).select_from(ImportJob).where(ws)) or 0
        rows = self.s.scalars(
            select(ImportJob)
            .where(ws)
            .order_by(ImportJob.started_at.desc(), ImportJob.id)
            .limit(limit)
            .offset(offset)
        )
        return list(rows), total


def fail_interrupted_jobs(ctx: Ctx) -> int:
    """At startup: a job still ``processing`` was cut off by a crash or restart; mark it failed
    (audited as the system actor) instead of leaving it in progress forever."""
    ctx = Ctx(ctx.s, ctx.workspace_id, ctx.clock, actor=Actor.SYSTEM)
    svc = BaseService(ctx)
    jobs = ctx.s.scalars(
        select(ImportJob).where(
            ImportJob.workspace_id == ctx.workspace_id, ImportJob.status == "processing"
        )
    ).all()
    for job in jobs:
        before = snapshot(job)
        job.status, job.error_code = "failed", "interrupted"
        job.finished_at = job.updated_at = ctx.now
        svc.record("update", "import_job", job.id, before, snapshot(job))
    if jobs:
        ctx.s.commit()
    return len(jobs)
