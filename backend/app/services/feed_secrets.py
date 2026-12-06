"""Keychain bookkeeping for feed addresses (security review 2026-12-05 #2, #12, #13).

Names are per workspace: ``feed:<workspace_id>:<feed_id>``. The keychain cannot be listed, so an
index entry per workspace (``feed-index:<workspace_id>``, a JSON list of feed ids) records which
secrets this app wrote; ``reconcile_feed_secrets`` deletes any indexed secret whose feed is gone
(after a restore, a failed commit or an interrupted delete). A failed deletion is remembered as a
tombstone (the secret's *name*) and retried at the next start. Duplicate-feed detection uses an
HMAC with a per-install key kept in the keychain, so the stored hash cannot be used to confirm a
guessed address.
"""

import contextlib
import hashlib
import hmac
import json
import logging
import secrets as pysecrets
from pathlib import Path

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db.models import CalendarFeed, Workspace
from app.security.secrets import SecretStore, SecretStoreUnavailable, add_tombstones

log = logging.getLogger("time_manger")


def secret_name(workspace_id: str, feed_id: str) -> str:
    return f"feed:{workspace_id}:{feed_id}"


def legacy_secret_name(feed_id: str) -> str:
    return f"feed:{feed_id}"


def index_name(workspace_id: str) -> str:
    return f"feed-index:{workspace_id}"


def hash_key_name(workspace_id: str) -> str:
    return f"feed-hash-key:{workspace_id}"


def load_index(store: SecretStore, workspace_id: str) -> list[str]:
    raw = store.get(index_name(workspace_id))
    try:
        data = json.loads(raw) if raw else []
    except ValueError:
        return []
    return [i for i in data if isinstance(i, str)] if isinstance(data, list) else []


def save_index(store: SecretStore, workspace_id: str, ids: list[str]) -> None:
    if ids:
        store.set(index_name(workspace_id), json.dumps(sorted(set(ids))))
    else:
        store.delete(index_name(workspace_id))


def index_add(store: SecretStore, workspace_id: str, feed_id: str) -> None:
    save_index(store, workspace_id, [*load_index(store, workspace_id), feed_id])


def index_remove(store: SecretStore, workspace_id: str, feed_id: str) -> None:
    save_index(store, workspace_id, [i for i in load_index(store, workspace_id) if i != feed_id])


def url_fingerprint(store: SecretStore, workspace_id: str, canonical_url: str) -> str:
    """HMAC-SHA256 of the address with the per-install key (created on first use)."""
    key = store.get(hash_key_name(workspace_id))
    if key is None:
        key = pysecrets.token_hex(32)
        store.set(hash_key_name(workspace_id), key)
    return hmac.new(key.encode(), canonical_url.encode(), hashlib.sha256).hexdigest()


def legacy_fingerprint(canonical_url: str) -> str:
    return hashlib.sha256(canonical_url.encode()).hexdigest()


def read_feed_url(store: SecretStore, workspace_id: str, feed_id: str) -> str | None:
    """The feed address; migrates a pre-workspace-scoped name (``feed:<id>``) on first read."""
    url = store.get(secret_name(workspace_id, feed_id))
    if url is not None:
        return url
    url = store.get(legacy_secret_name(feed_id))
    if url is not None:
        store.set(secret_name(workspace_id, feed_id), url)
        index_add(store, workspace_id, feed_id)
        store.delete(legacy_secret_name(feed_id))
    return url


def delete_feed_secret(
    store: SecretStore, workspace_id: str, feed_id: str, tombstones: Path | None
) -> bool:
    """Remove a feed's secret and its index entry. On failure the names are tombstoned (retried at
    startup) and False is returned."""
    names = [secret_name(workspace_id, feed_id), legacy_secret_name(feed_id)]
    failed: list[str] = []
    for name in names:
        try:
            store.delete(name)
        except SecretStoreUnavailable:
            failed.append(name)
    with contextlib.suppress(SecretStoreUnavailable):  # the index only helps find orphans
        index_remove(store, workspace_id, feed_id)
    if failed and tombstones is not None:
        add_tombstones(tombstones, failed)
    return not failed


def feed_pairs(session: Session) -> list[tuple[str, str]]:
    """``(workspace_id, feed_id)`` of every feed in the database (all workspaces)."""
    return [(w, i) for w, i in session.execute(select(CalendarFeed.workspace_id, CalendarFeed.id))]


def reconcile_feed_secrets(
    session: Session,
    store: SecretStore,
    tombstones: Path | None,
    *,
    extra: list[tuple[str, str]] | None = None,
) -> dict[str, int]:
    """Delete keychain secrets whose feed no longer exists and rebuild each workspace's index.

    ``extra`` are ``(workspace_id, feed_id)`` pairs known to have existed before a database swap
    (restore). Returns counts; never raises for a keychain error (it is counted as ``failed``)."""
    result = {"removed": 0, "failed": 0}
    db = set(feed_pairs(session))
    workspaces = {w for w, _ in db} | {w for w, _ in (extra or [])}
    workspaces |= set(session.scalars(select(Workspace.id)))
    for ws in workspaces:
        in_db = {i for w, i in db if w == ws}
        try:
            indexed = set(load_index(store, ws))
            orphans = (indexed | {i for w, i in (extra or []) if w == ws}) - in_db
            for feed_id in orphans:
                if delete_feed_secret(store, ws, feed_id, tombstones):
                    result["removed"] += 1
                else:
                    result["failed"] += 1
            keep = {i for i in in_db if i in indexed or store.get(secret_name(ws, i)) is not None}
            if keep != indexed - orphans or orphans:
                save_index(store, ws, sorted(keep))
        except SecretStoreUnavailable:
            result["failed"] += 1
            log.warning("Keychain reconcile skipped: the keychain is not available")
    return result
