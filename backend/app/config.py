"""Application settings (environment prefix ``TM_``). No ``.env`` file is ever read."""

from pathlib import Path

from pydantic import Field, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

# backend/app/config.py -> repo root is three levels up.
REPO_ROOT = Path(__file__).resolve().parents[2]
DEFAULT_DATA_DIR = REPO_ROOT / ".data"
LOOPBACK = "127.0.0.1"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="TM_", extra="ignore")

    data_dir: Path = DEFAULT_DATA_DIR
    host: str = LOOPBACK
    port: int = Field(default=8000, ge=1, le=65535)
    # Internal escape hatch for tests/containers; intentionally undocumented for users.
    allow_remote: bool = False
    allowed_origins: str = "http://127.0.0.1:5173,http://localhost:5173"
    max_body_bytes: int = Field(default=1_000_000, ge=1_024)
    # AI is not part of Phase 2. The only valid provider is "none".
    ai_provider: str = "none"

    @model_validator(mode="after")
    def _loopback_only(self) -> "Settings":
        if self.host != LOOPBACK and not self.allow_remote:
            raise ValueError(f"The API only binds to {LOOPBACK}; refusing host {self.host!r}.")
        return self

    @property
    def origins(self) -> list[str]:
        return [o.strip() for o in self.allowed_origins.split(",") if o.strip()]

    @property
    def allowed_hosts(self) -> set[str]:
        return {f"{LOOPBACK}:{self.port}", f"localhost:{self.port}"}

    @property
    def db_path(self) -> Path:
        return self.data_dir / "time-manger.db"

    @property
    def token_path(self) -> Path:
        return self.data_dir / "session-token"
