"""Subscribed iCalendar feeds (docs/INTEGRATIONS.md source 19).

A feed URL is a credential (often a secret token): it is kept in the OS keychain under
``feed:<id>``; the database stores only the host name. Refreshing fetches with the SSRF guard
(``app.ingestion.netfetch``: https, public addresses, 5 MB, 15 s, 3 redirects) and a conditional GET
(ETag / Last-Modified), then parses in the sandbox child and puts every event into the AI Inbox for
review. Nothing becomes a calendar event without approval. Items dedupe on ``UID#SEQUENCE``.
"""

import asyncio
import logging
from collections.abc import Callable
from dataclasses import dataclass
from datetime import timedelta
from typing import Any
from urllib.parse import urlsplit

from sqlalchemy import func, select
from starlette.concurrency import run_in_threadpool

from app.config import Settings
from app.db.models import (
    CalendarEvent,
    CalendarFeed,
    ImportJob,
    InboxItem,
    Note,
    Source,
    SourceItem,
    Task,
)
from app.errors import Conflict, NotFound, ValidationFailed
from app.ingestion.base import ImportedItem, IngestError, clean_label, sha256_hex
from app.ingestion.netfetch import fetch, normalize_url, resolve_public
from app.ingestion.sandbox import check_rate
from app.security.secrets import SecretStore, SecretStoreUnavailable, retry_tombstones
from app.services.base import BaseService, Ctx, snapshot
from app.services.feed_secrets import (
    delete_feed_secret,
    index_add,
    legacy_fingerprint,
    read_feed_url,
    reconcile_feed_secrets,
    secret_name,
    url_fingerprint,
)
from app.services.ingestion import IngestionService

log = logging.getLogger("time_manger")
MIN_INTERVAL, MAX_INTERVAL, DEFAULT_INTERVAL = 15, 7 * 24 * 60, 360
MAX_BACKOFF_MINUTES = 24 * 60
MAX_FEEDS = 50
MAX_PENDING_PER_FEED = 1_000  # proposals waiting for review, per feed
STATUSES = ("active", "paused", "error")


@dataclass
class RefreshSummary:
    feed_id: str
    job_id: str | None = None
    not_modified: bool = False
    unchanged: bool = False
    items_created: int = 0
    items_duplicate: int = 0
    items_failed: int = 0
    error_code: str | None = None


def _has_calendar_header(body: bytes) -> bool:
    return body[:2048].lstrip(b"\xef\xbb\xbf \t\r\n").upper().startswith(b"BEGIN:VCALENDAR")


class FeedService(BaseService):
    def __init__(self, ctx: Ctx, settings: Settings, secrets: SecretStore) -> None:
        super().__init__(ctx)
        self.settings = settings
        self.secrets = secrets
        self.ing = IngestionService(ctx, settings)  # sets ctx.actor to the adapter
        self.tombstones = settings.secret_tombstone_path

    def _rate_limit(self) -> None:
        check_rate(f"feeds:{self.settings.db_path}", self.settings.import_rate_per_minute)

    # ---- reads -------------------------------------------------------------------------------
    def get(self, feed_id: str) -> CalendarFeed:
        feed = self.get_scoped(CalendarFeed, feed_id)
        if feed is None:
            raise NotFound("Feed not found")
        return feed

    def all_feeds(self) -> list[CalendarFeed]:
        return list(
            self.s.scalars(
                select(CalendarFeed)
                .where(CalendarFeed.workspace_id == self.ctx.workspace_id)
                .order_by(CalendarFeed.created_at, CalendarFeed.id)
            )
        )

    # ---- create / update / delete --------------------------------------------------------------
    def subscribe(self, url: str, label: str | None, interval_minutes: int | None) -> CalendarFeed:
        self._rate_limit()
        canonical = normalize_url(url)
        host = urlsplit(canonical).hostname or ""
        try:  # refuse private/loopback targets up front; an unreachable DNS only fails later
            from app.ingestion import netfetch

            resolve_public(host, netfetch.system_resolver)
        except IngestError as exc:
            if exc.code == "url_blocked":
                raise
        interval = self._interval(interval_minutes)
        ws = self.ctx.workspace_id
        try:
            url_hash = url_fingerprint(self.secrets, ws, canonical)
        except SecretStoreUnavailable as exc:
            raise self._no_keychain() from exc
        if self.s.scalar(
            select(CalendarFeed.id).where(
                CalendarFeed.workspace_id == ws,
                CalendarFeed.url_hash.in_([url_hash, legacy_fingerprint(canonical)]),
            )
        ):
            raise Conflict("This feed is already subscribed.", code="feed_exists")
        count = len(self.all_feeds())
        if count >= MAX_FEEDS:
            raise Conflict("Too many feeds.", code="feed_limit")
        name = clean_label(label or "", 200) or host
        source = self.add(Source, adapter="ics_feed", display_name=name[:200], status="ready")
        self.s.flush()  # the source row must exist before the feed that references it
        feed = self.add(
            CalendarFeed, label=name, host=host[:255], url_hash=url_hash, source_id=source.id,
            status="active", interval_minutes=interval, consecutive_failures=0, items_imported=0,
            next_fetch_at=self.ctx.now,
        )  # fmt: skip
        self.s.flush()
        try:
            self.secrets.set(secret_name(ws, feed.id), canonical)  # never touches SQLite
            index_add(self.secrets, ws, feed.id)
        except SecretStoreUnavailable as exc:
            self.s.rollback()
            delete_feed_secret(self.secrets, ws, feed.id, self.tombstones)
            raise self._no_keychain() from exc
        try:
            self.record("create", "source", source.id, None, snapshot(source))
            self.record("create", "calendar_feed", feed.id, None, snapshot(feed))
            self.s.commit()
        except Exception:
            self.s.rollback()
            delete_feed_secret(self.secrets, ws, feed.id, self.tombstones)  # no orphan secret
            raise
        return feed

    @staticmethod
    def _no_keychain() -> Conflict:
        return Conflict(
            "The OS keychain is not available, so the feed address cannot be stored safely.",
            code="secret_store_unavailable",
        )

    @staticmethod
    def _interval(value: int | None) -> int:
        if value is None:
            return DEFAULT_INTERVAL
        if not MIN_INTERVAL <= value <= MAX_INTERVAL:
            raise ValidationFailed(
                f"The refresh interval must be {MIN_INTERVAL} to {MAX_INTERVAL} minutes."
            )
        return value

    def update(
        self,
        feed_id: str,
        *,
        label: str | None = None,
        interval_minutes: int | None = None,
        paused: bool | None = None,
    ) -> CalendarFeed:
        feed = self.get(feed_id)
        before = snapshot(feed)
        if label is not None:
            feed.label = clean_label(label, 200) or feed.host
        if interval_minutes is not None:
            feed.interval_minutes = self._interval(interval_minutes)
        if paused is True:
            feed.status = "paused"
        elif paused is False and feed.status == "paused":
            feed.status, feed.next_fetch_at = "active", self.ctx.now
        feed.updated_at = self.ctx.now
        self.record("update", "calendar_feed", feed.id, before, snapshot(feed))
        self.s.commit()
        return feed

    def delete(self, feed_id: str, *, delete_imported: bool) -> dict[str, Any]:
        """Unsubscribe. Optionally also remove everything imported from this feed (items and
        pending proposals); events already created from approved proposals are kept. Without
        ``delete_imported`` the Source row stays (status ``unsubscribed``) so the imported items
        keep their provenance and can still be deleted by source later."""
        feed = self.get(feed_id)
        removed: dict[str, Any] = {"source_items": 0, "inbox_items": 0, "kept_referenced": 0}
        source = self.s.get(Source, feed.source_id) if feed.source_id else None
        if delete_imported and source is not None:
            self._delete_imported(source, removed)
        # If the keychain refuses, the secret's name is remembered and deleted at the next start;
        # the answer says so instead of claiming success.
        removed["secret_removed"] = delete_feed_secret(
            self.secrets, feed.workspace_id, feed.id, self.tombstones
        )
        self.record("delete", "calendar_feed", feed.id, snapshot(feed), {"deleted": removed})
        self.s.delete(feed)
        self.s.flush()
        if source is not None and delete_imported:
            self.record("delete", "source", source.id, snapshot(source), None)
            self.s.delete(source)
        elif source is not None:
            before = snapshot(source)
            source.status, source.updated_at = "unsubscribed", self.ctx.now
            self.record("update", "source", source.id, before, snapshot(source))
        self.s.commit()
        self.checkpoint()
        return removed

    def _referenced(self, source_item_id: str) -> bool:
        return any(
            self.s.scalar(select(m.id).where(m.source_item_id == source_item_id).limit(1))
            for m in (Note, Task, CalendarEvent)
        )

    def _delete_imported(self, source: Source, removed: dict[str, int]) -> None:
        items = self.s.scalars(select(SourceItem).where(SourceItem.source_id == source.id)).all()
        job_ids: set[str] = set()
        for si in items:
            for row in self.s.scalars(select(InboxItem).where(InboxItem.source_item_id == si.id)):
                self.record("delete", "inbox_item", row.id, snapshot(row), None)
                self.s.delete(row)
                removed["inbox_items"] += 1
            if si.job_id:
                job_ids.add(si.job_id)
            if self._referenced(si.id):  # keep provenance (untrusted marker), drop the content
                before = snapshot(si)
                si.title, si.external_id, si.meta, si.text = "", None, {}, ""
                si.content_hash = f"deleted:{si.id}"
                si.processing_status = "source_deleted"
                self.record("update", "source_item", si.id, before, snapshot(si))
                removed["kept_referenced"] += 1
            else:
                self.record("delete", "source_item", si.id, snapshot(si), None)
                self.s.delete(si)
                removed["source_items"] += 1
        self.s.flush()
        for jid in job_ids:  # the job label is the feed's name: drop it
            job = self.s.get(ImportJob, jid)
            if job is not None and job.label:
                before = snapshot(job)
                job.label, job.content_hash = "", ""
                self.record("update", "import_job", job.id, before, snapshot(job))

    # ---- refresh -----------------------------------------------------------------------------
    def due(self) -> list[CalendarFeed]:
        now = self.ctx.now
        return [
            f
            for f in self.all_feeds()
            if f.status != "paused" and (f.next_fetch_at is None or f.next_fetch_at <= now)
        ]

    def refresh_due(self, stop: Callable[[], bool] | None = None) -> list[RefreshSummary]:
        out: list[RefreshSummary] = []
        for feed in self.due():
            if stop is not None and stop():
                break  # a restore or delete-all is waiting
            out.append(self.refresh(feed.id, manual=False))
            if out[-1].error_code == "import_busy":
                break  # one import at a time: try the rest on the next pass
        return out

    def refresh(self, feed_id: str, *, force: bool = False, manual: bool = True) -> RefreshSummary:
        feed = self.get(feed_id)
        if manual:
            self._rate_limit()
        summary = RefreshSummary(feed_id=feed.id)
        before = snapshot(feed)
        now = self.ctx.now
        feed.last_fetched_at = now
        try:
            url = read_feed_url(self.secrets, feed.workspace_id, feed.id)
        except SecretStoreUnavailable:
            url = None
        try:
            if url is None:
                raise IngestError("feed_secret_missing", "The feed address is missing.", 409)
            self._fetch_and_import(feed, url, force, summary)
            feed.status, feed.error_code, feed.consecutive_failures = "active", None, 0
            feed.last_success_at = now
            feed.next_fetch_at = now + timedelta(minutes=feed.interval_minutes)
        except IngestError as exc:
            summary.error_code = exc.code
            feed.status, feed.error_code = "error", exc.code[:40]
            if exc.code == "import_busy":  # not the feed's fault: retry soon, no back-off
                feed.next_fetch_at = now + timedelta(minutes=5)
            else:
                feed.consecutive_failures += 1
                delay = min(
                    feed.interval_minutes * 2 ** min(feed.consecutive_failures, 5),
                    MAX_BACKOFF_MINUTES,
                )
                feed.next_fetch_at = now + timedelta(minutes=delay)
        feed.items_imported += summary.items_created
        feed.updated_at = now
        self.record("update", "calendar_feed", feed.id, before, snapshot(feed))
        self.s.commit()
        return summary

    def _fetch_and_import(
        self, feed: CalendarFeed, url: str, force: bool, summary: RefreshSummary
    ) -> None:
        res = fetch(
            url,
            accept="text/calendar, text/plain;q=0.8, */*;q=0.1",
            etag=None if force else feed.etag,
            last_modified=None if force else feed.last_modified,
        )
        if res.not_modified:
            summary.not_modified = True
            return
        if not _has_calendar_header(res.body):
            raise IngestError("not_icalendar", "The address did not return a calendar feed.")
        body_hash = sha256_hex(res.body)
        feed.etag = _header(res.headers.get("etag"), 300)
        feed.last_modified = _header(res.headers.get("last-modified"), 100)
        if body_hash == feed.body_hash and not force:
            summary.unchanged = True  # same bytes as last time: nothing to parse
            return
        source = self.s.get(Source, feed.source_id) if feed.source_id else None
        if source is None:  # the Source row was removed: recreate it
            source = self.add(Source, adapter="ics_feed", display_name=feed.label, status="ready")
            self.s.flush()
            feed.source_id = source.id
        now = self.ctx.now
        pending = self._pending_count(source.id)

        def skip(item: ImportedItem) -> str | None:
            nonlocal pending
            ev = item.event
            if ev is None:
                return None
            if ev.end_at < now:
                return "past_event_skipped"
            if pending >= MAX_PENDING_PER_FEED:  # a feed cannot flood the inbox
                return "pending_limit_reached"
            pending += 1
            return None

        # The job label is the feed's name, never its address (the path may hold a secret token).
        job = self.ing.ingest_feed(source, feed.label or feed.host, res.body, skip)
        feed.body_hash = body_hash
        summary.job_id = job.id
        summary.items_created = job.items_created
        summary.items_duplicate = job.items_duplicate
        summary.items_failed = job.items_failed

    def _pending_count(self, source_id: str) -> int:
        return (
            self.s.scalar(
                select(func.count())
                .select_from(InboxItem)
                .join(SourceItem, SourceItem.id == InboxItem.source_item_id)
                .where(SourceItem.source_id == source_id, InboxItem.status == "pending_review")
            )
            or 0
        )

    def upgrade_url_hashes(self) -> int:
        """Replace legacy unsalted SHA-256 fingerprints by the keyed HMAC (needs the keychain)."""
        changed = 0
        for feed in self.all_feeds():
            try:
                url = read_feed_url(self.secrets, feed.workspace_id, feed.id)
                if url is None:
                    continue
                want = url_fingerprint(self.secrets, feed.workspace_id, url)
            except SecretStoreUnavailable:
                break
            if feed.url_hash != want:
                before = snapshot(feed)
                feed.url_hash, feed.updated_at = want, self.ctx.now
                self.record("update", "calendar_feed", feed.id, before, snapshot(feed))
                changed += 1
        if changed:
            self.s.commit()
        return changed


def _header(value: str | None, limit: int) -> str | None:
    if not value:
        return None
    value = "".join(c for c in value if 0x20 <= ord(c) < 0x7F).strip()
    return value[:limit] or None


# ---- background polling --------------------------------------------------------------------------
def poll_once(app_state: Any) -> int:
    """Refresh every feed that is due (own session, attributed to the adapter). Returns how many."""
    from sqlalchemy.orm import Session

    lock = getattr(app_state, "maintenance_lock", None)
    if lock is not None and not lock.acquire(blocking=False):
        return 0  # a restore / delete-all is running: skip this pass
    try:
        requested = getattr(app_state, "maintenance_requested", None)
        stop = requested.is_set if requested is not None else None
        with Session(app_state.engine, expire_on_commit=False) as session:
            ctx = Ctx(session, app_state.workspace_id, app_state.clock)
            svc = FeedService(ctx, app_state.settings, app_state.secrets)
            try:
                return len(svc.refresh_due(stop))
            except Exception as exc:  # noqa: BLE001 - never let the poller die; no content in logs
                session.rollback()
                log.error("Feed poll failed: %s", type(exc).__name__)
                return 0
    finally:
        if lock is not None:
            lock.release()


def startup_maintenance(app_state: Any) -> None:
    """At start: retry failed keychain deletions, remove orphaned secrets, upgrade fingerprints.
    Never blocks or fails the start."""
    from sqlalchemy.orm import Session

    st = app_state
    try:
        retry_tombstones(st.settings.secret_tombstone_path, st.secrets)
        with Session(st.engine, expire_on_commit=False) as session:
            reconcile_feed_secrets(session, st.secrets, st.settings.secret_tombstone_path)
            ctx = Ctx(session, st.workspace_id, st.clock)
            FeedService(ctx, st.settings, st.secrets).upgrade_url_hashes()
    except Exception as exc:  # noqa: BLE001
        log.warning("Feed secret maintenance skipped: %s", type(exc).__name__)


def start_feed_poller(app: Any) -> "asyncio.Task[None] | None":
    """A task that checks for due feeds every ``feed_poll_seconds`` (0 disables it)."""
    interval = app.state.settings.feed_poll_seconds
    if interval <= 0:
        return None

    async def loop() -> None:
        while True:
            await asyncio.sleep(interval)
            await run_in_threadpool(poll_once, app.state)

    return asyncio.create_task(loop())
