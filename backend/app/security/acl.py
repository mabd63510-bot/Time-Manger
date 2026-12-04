"""Restrict the data directory to the current user (stdlib only).

Windows: protected DACL (no inheritance) granting only the current user and SYSTEM, applied with
``icacls`` (argument list, no shell) and verified by parsing ``icacls`` output.
POSIX: mode 0700, verified.
"""

import getpass
import os
import re
import stat
import subprocess  # noqa: S404 - fixed executable, argument list, no shell
import sys
from pathlib import Path


class DataDirPermissionError(RuntimeError):
    pass


def _icacls() -> str:
    return str(Path(os.environ.get("SYSTEMROOT", r"C:\Windows")) / "System32" / "icacls.exe")


def _current_principal() -> str:
    domain = os.environ.get("USERDOMAIN", "")
    user = os.environ.get("USERNAME") or getpass.getuser()
    return f"{domain}\\{user}" if domain else user


def _run_icacls(*args: str) -> str:
    proc = subprocess.run(  # noqa: S603
        [_icacls(), *args], capture_output=True, text=True, check=False, timeout=30
    )
    if proc.returncode != 0:
        raise DataDirPermissionError(f"icacls failed ({proc.returncode}): {proc.stderr.strip()}")
    return proc.stdout


def apply_windows_acl(path: Path) -> None:
    me = _current_principal()
    _run_icacls(
        str(path), "/inheritance:r",
        "/grant:r", f"{me}:(OI)(CI)F",
        "/grant:r", "SYSTEM:(OI)(CI)F",
    )  # fmt: skip


def windows_principals(path: Path) -> set[str]:
    """Principals with any access entry on ``path`` (lower-cased)."""
    out = _run_icacls(str(path))
    principals: set[str] = set()
    for line in out.splitlines():
        text = line.strip()
        if not text or text.startswith("Successfully processed"):
            continue
        if text.startswith(str(path)):
            text = text[len(str(path)) :].strip()
        match = re.match(r"^(.+?):\(", text)
        if match:
            principals.add(match.group(1).strip().lower())
    return principals


def verify_windows_acl(path: Path) -> None:
    allowed = {_current_principal().lower(), "nt authority\\system", "system"}
    extra = windows_principals(path) - allowed
    if extra:
        raise DataDirPermissionError(
            f"Data directory {path} is accessible by other principals: {sorted(extra)}"
        )


def secure_data_dir(path: Path) -> None:
    """Create ``path`` if needed, restrict it to the current user and verify; raise otherwise."""
    path.mkdir(parents=True, exist_ok=True)
    if sys.platform == "win32":
        apply_windows_acl(path)
        verify_windows_acl(path)
    else:
        os.chmod(path, 0o700)
        if stat.S_IMODE(path.stat().st_mode) & 0o077:
            raise DataDirPermissionError(f"Data directory {path} is accessible by other users")
