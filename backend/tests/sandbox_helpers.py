"""Module-level functions run inside the spawned child process by tests/test_review_fixes.py."""

import time

from app.ingestion.base import IngestError


def echo(value):
    return value


def sleep_forever() -> None:
    time.sleep(3600)


def allocate(megabytes: int) -> int:
    block = bytearray(megabytes * 1024 * 1024)
    return len(block)


def refuse() -> None:
    raise IngestError("empty_input", "nothing", 422)
