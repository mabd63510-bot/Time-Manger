"""Session token: generated at startup, written to a file only (never logged)."""

import contextlib
import os
import secrets
from pathlib import Path


def generate_token() -> str:
    return secrets.token_urlsafe(32)


def write_token_file(path: Path, token: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(path.name + ".tmp")
    tmp.write_text(token, encoding="ascii")
    with contextlib.suppress(OSError):  # best effort on Windows
        os.chmod(tmp, 0o600)
    os.replace(tmp, path)
