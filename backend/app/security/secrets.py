"""Secret storage: the OS keychain (``keyring``) only. Secrets never go to SQLite, files or logs.

A subscribed calendar feed URL is treated as a credential (it often carries a secret token), so it
is kept here; the database holds only the feed id and the host name. ``MemorySecretStore`` exists
for tests and for ``TM_SECRET_BACKEND=memory`` (nothing survives a restart).
"""

from __future__ import annotations

import logging
from typing import Protocol

log = logging.getLogger("time_manger")
SERVICE = "TimeManger"


class SecretStoreUnavailable(RuntimeError):
    """No usable OS keychain backend (for example a headless Linux session)."""


class SecretStore(Protocol):
    def set(self, name: str, value: str) -> None: ...
    def get(self, name: str) -> str | None: ...
    def delete(self, name: str) -> None: ...


class MemorySecretStore:
    def __init__(self) -> None:
        self._data: dict[str, str] = {}

    def set(self, name: str, value: str) -> None:
        self._data[name] = value

    def get(self, name: str) -> str | None:
        return self._data.get(name)

    def delete(self, name: str) -> None:
        self._data.pop(name, None)


class KeyringSecretStore:
    """Windows Credential Manager, macOS Keychain or Secret Service through ``keyring``."""

    def __init__(self) -> None:
        import keyring

        self._kr = keyring

    def set(self, name: str, value: str) -> None:
        try:
            self._kr.set_password(SERVICE, name, value)
        except Exception as exc:  # noqa: BLE001 - backend errors vary; never include the value
            log.error("Keychain write failed: %s", type(exc).__name__)
            raise SecretStoreUnavailable("The OS keychain could not store the secret.") from exc

    def get(self, name: str) -> str | None:
        try:
            return self._kr.get_password(SERVICE, name)
        except Exception as exc:  # noqa: BLE001
            log.error("Keychain read failed: %s", type(exc).__name__)
            raise SecretStoreUnavailable("The OS keychain could not be read.") from exc

    def delete(self, name: str) -> None:
        try:
            self._kr.delete_password(SERVICE, name)
        except self._kr.errors.PasswordDeleteError:
            return  # already gone
        except Exception as exc:  # noqa: BLE001
            log.error("Keychain delete failed: %s", type(exc).__name__)
            raise SecretStoreUnavailable("The OS keychain could not delete the secret.") from exc


def make_secret_store(backend: str) -> SecretStore:
    return MemorySecretStore() if backend == "memory" else KeyringSecretStore()
