"""Secret storage: the OS keychain (``keyring``) only. Secrets never go to SQLite, files or logs.

A subscribed calendar feed URL is treated as a credential (it often carries a secret token), so it
is kept here; the database holds only the feed id and the host name. ``MemorySecretStore`` exists
for tests and for ``TM_SECRET_BACKEND=memory`` (nothing survives a restart; refused in packaged
builds). The keyring backend is verified: only a real OS keychain (Windows Credential Manager,
macOS Keychain, Secret Service, KWallet) is accepted. A null, fail or plaintext backend is
"unavailable" and refuses to store anything.

``tombstones`` are secret *names* (ids, never values) whose deletion failed; they are retried at the
next start so a keychain error never leaves an orphaned credential unnoticed.
"""

from __future__ import annotations

import contextlib
import json
import logging
import os
import sys
from pathlib import Path
from typing import Protocol

log = logging.getLogger("time_manger")
SERVICE = "TimeManger"
KIND_OS = "os_keychain"
KIND_MEMORY = "memory"
KIND_UNAVAILABLE = "unavailable"
_OS_BACKEND_PREFIXES = (
    "keyring.backends.Windows",
    "keyring.backends.macOS",
    "keyring.backends.SecretService",
    "keyring.backends.kwallet",
    "keyring.backends.libsecret",
)


class SecretStoreUnavailable(RuntimeError):
    """No usable OS keychain backend (for example a headless Linux session)."""


class SecretStore(Protocol):
    kind: str

    def set(self, name: str, value: str) -> None: ...
    def get(self, name: str) -> str | None: ...
    def delete(self, name: str) -> None: ...


class MemorySecretStore:
    kind = KIND_MEMORY

    def __init__(self) -> None:
        self._data: dict[str, str] = {}

    def set(self, name: str, value: str) -> None:
        self._data[name] = value

    def get(self, name: str) -> str | None:
        return self._data.get(name)

    def delete(self, name: str) -> None:
        self._data.pop(name, None)


def keyring_backend_is_os(backend: object) -> bool:
    """True if ``backend`` (or every member of a chainer) is a real OS keychain."""
    members = getattr(backend, "backends", None)
    parts = list(members) if members else [backend]
    return bool(parts) and all(type(b).__module__.startswith(_OS_BACKEND_PREFIXES) for b in parts)


class KeyringSecretStore:
    """Windows Credential Manager, macOS Keychain or Secret Service through ``keyring``."""

    def __init__(self, *, allow_any_backend: bool = False) -> None:
        import keyring

        self._kr = keyring
        try:
            ok = allow_any_backend or keyring_backend_is_os(keyring.get_keyring())
        except Exception:  # noqa: BLE001
            ok = False
        self.kind = KIND_OS if ok else KIND_UNAVAILABLE
        if not ok:
            log.warning("No OS keychain backend is available: feed addresses cannot be stored.")

    def _require(self) -> None:
        if self.kind != KIND_OS:
            raise SecretStoreUnavailable("No OS keychain is available on this computer.")

    def set(self, name: str, value: str) -> None:
        self._require()
        try:
            self._kr.set_password(SERVICE, name, value)
        except Exception as exc:  # noqa: BLE001 - backend errors vary; never include the value
            log.error("Keychain write failed: %s", type(exc).__name__)
            raise SecretStoreUnavailable("The OS keychain could not store the secret.") from exc

    def get(self, name: str) -> str | None:
        self._require()
        try:
            return self._kr.get_password(SERVICE, name)
        except Exception as exc:  # noqa: BLE001
            log.error("Keychain read failed: %s", type(exc).__name__)
            raise SecretStoreUnavailable("The OS keychain could not be read.") from exc

    def delete(self, name: str) -> None:
        self._require()
        try:
            self._kr.delete_password(SERVICE, name)
        except self._kr.errors.PasswordDeleteError:
            return  # already gone
        except Exception as exc:  # noqa: BLE001
            log.error("Keychain delete failed: %s", type(exc).__name__)
            raise SecretStoreUnavailable("The OS keychain could not delete the secret.") from exc


def make_secret_store(backend: str) -> SecretStore:
    if backend == "memory":
        log.warning("TM_SECRET_BACKEND=memory: secrets are kept in memory only and are lost.")
        return MemorySecretStore()
    return KeyringSecretStore()


def is_packaged_build() -> bool:
    return bool(getattr(sys, "frozen", False))


# ---- tombstones: names whose deletion failed ---------------------------------------------------
def load_tombstones(path: Path) -> list[str]:
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return []
    return [n for n in data if isinstance(n, str)] if isinstance(data, list) else []


def _save_tombstones(path: Path, names: list[str]) -> None:
    if not names:
        with contextlib.suppress(OSError):
            path.unlink(missing_ok=True)
        return
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(sorted(set(names))), encoding="utf-8")
    os.replace(tmp, path)


def add_tombstones(path: Path, names: list[str]) -> None:
    if names:
        _save_tombstones(path, [*load_tombstones(path), *names])


def retry_tombstones(path: Path, store: SecretStore) -> int:
    """Try again to delete every recorded name; returns how many remain."""
    remaining: list[str] = []
    for name in load_tombstones(path):
        try:
            store.delete(name)
        except SecretStoreUnavailable:
            remaining.append(name)
    _save_tombstones(path, remaining)
    return len(remaining)
