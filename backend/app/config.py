"""Application settings (environment prefix ``TM_``). No ``.env`` file is ever read."""

import os
import sys
from pathlib import Path

from pydantic import Field, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

LOOPBACK = "127.0.0.1"


def default_data_dir() -> Path:
    """Per-user application data directory (stdlib only; no repo-relative default)."""
    if sys.platform == "win32":
        base = os.environ.get("LOCALAPPDATA") or str(Path.home() / "AppData" / "Local")
        return Path(base) / "TimeManger"
    if sys.platform == "darwin":
        return Path.home() / "Library" / "Application Support" / "TimeManger"
    base = os.environ.get("XDG_DATA_HOME") or str(Path.home() / ".local" / "share")
    return Path(base) / "TimeManger"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="TM_", extra="ignore")

    data_dir: Path = Field(default_factory=default_data_dir)
    host: str = LOOPBACK
    port: int = Field(default=8000, ge=1, le=65535)
    allowed_origins: str = "http://127.0.0.1:5173,http://localhost:5173"
    # Hosts a trusted dev proxy may announce in X-Forwarded-Host.
    allowed_forwarded_hosts: str = "127.0.0.1:5173,localhost:5173"
    max_body_bytes: int = Field(default=1_000_000, ge=1_024)
    # Imports: uploads use a separate, larger body limit than ordinary JSON requests.
    max_upload_bytes: int = Field(default=20 * 1024 * 1024, ge=1_024, le=200 * 1024 * 1024)
    import_timeout_seconds: float = Field(default=30.0, ge=1.0, le=300.0)
    import_max_pages: int = Field(default=300, ge=1, le=5_000)  # PDF pages / slides / sheets
    import_max_chars: int = Field(default=2_000_000, ge=1_000, le=20_000_000)
    import_max_events: int = Field(default=2_000, ge=1, le=20_000)
    # Restrict the data directory to the current user (and SYSTEM on Windows) and verify it.
    enforce_acl: bool = True
    # AI is not part of Phase 2. The only valid provider is "none".
    ai_provider: str = "none"

    @model_validator(mode="after")
    def _loopback_only(self) -> "Settings":
        if self.host != LOOPBACK:
            raise ValueError(f"The API only binds to {LOOPBACK}; refusing host {self.host!r}.")
        return self

    @property
    def origins(self) -> list[str]:
        return [o.strip() for o in self.allowed_origins.split(",") if o.strip()]

    @property
    def forwarded_hosts(self) -> set[str]:
        return {h.strip().lower() for h in self.allowed_forwarded_hosts.split(",") if h.strip()}

    @property
    def allowed_hosts(self) -> set[str]:
        return {f"{LOOPBACK}:{self.port}", f"localhost:{self.port}"}

    @property
    def db_path(self) -> Path:
        return self.data_dir / "time-manger.db"

    @property
    def backups_dir(self) -> Path:
        return self.data_dir / "backups"

    @property
    def token_path(self) -> Path:
        return self.data_dir / "session-token"
