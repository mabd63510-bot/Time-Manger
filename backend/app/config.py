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
    # Binary files are parsed in a child process capped at this much memory and killed at the
    # time limit; only one import runs at a time. Imports per rolling minute are limited.
    import_memory_limit_mb: int = Field(default=1024, ge=128, le=8192)
    import_rate_per_minute: int = Field(default=30, ge=1, le=600)
    # Restrict the data directory to the current user (and SYSTEM on Windows) and verify it.
    enforce_acl: bool = True
    # ---- AI (ASTA). Off by default: the app is fully functional with provider "none". ----
    ai_provider: str = "none"  # "none" | "ollama" (Ollama is reached on 127.0.0.1 only)
    ai_base_url: str = "http://127.0.0.1:11434"
    ai_chat_model: str = "qwen3.5:4b-q4_K_M"  # met the decision rule in evals/RESULTS.md
    ai_extraction_model: str = "qwen3.5:4b-q4_K_M"
    ai_embedding_model: str = "bge-m3"
    ai_num_ctx: int = Field(default=8192, ge=2048, le=131072)
    ai_keep_alive: str = "5m"
    ai_timeout_s: float = Field(default=120.0, gt=0, le=3600)
    ai_use_embeddings: bool = True  # memory search falls back to keywords if embeddings fail
    # Run extraction on every finished import in the background. Off by default: it uses the GPU.
    ai_auto_extract: bool = False
    ai_extract_max_chunks: int = Field(default=6, ge=1, le=30)
    # ---- Voice (Phase 10). Speech output is done by the browser with local OS voices. ----
    stt_provider: str = "none"  # "none" | "whisper_cpp"
    stt_model: str = "small"  # "small" (ggml-small-q5_1) | "large" (ggml-large-v3-turbo-q5_0)
    whisper_bin: Path | None = None  # default: <LOCALAPPDATA>\Programs\whisper.cppin\Release
    whisper_model_path: Path | None = None  # overrides stt_model
    stt_timeout_seconds: float = Field(default=90.0, gt=0, le=600)
    stt_max_bytes: int = Field(default=10 * 1024 * 1024, ge=1_024, le=50 * 1024 * 1024)
    stt_max_seconds: float = Field(default=120.0, gt=0, le=600)
    stt_threads: int = Field(default=4, ge=1, le=32)
    # ---- Integrations (Phase 12). ----
    # Where secrets (a subscribed feed URL is one) are kept: the OS keychain. "memory" keeps them
    # only for the life of the process (tests, or a machine without a keychain).
    secret_backend: str = "keyring"  # noqa: S105 - "keyring" | "memory", not a secret
    # How often the background task looks for feeds that are due (0: manual refresh only).
    feed_poll_seconds: int = Field(default=900, ge=0, le=86_400)

    @model_validator(mode="after")
    def _loopback_only(self) -> "Settings":
        if self.host != LOOPBACK:
            raise ValueError(f"The API only binds to {LOOPBACK}; refusing host {self.host!r}.")
        if self.ai_provider not in ("none", "ollama"):
            raise ValueError("TM_AI_PROVIDER must be 'none' or 'ollama'.")
        if self.stt_provider not in ("none", "whisper_cpp"):
            raise ValueError("TM_STT_PROVIDER must be 'none' or 'whisper_cpp'.")
        if self.secret_backend not in ("keyring", "memory"):
            raise ValueError("TM_SECRET_BACKEND must be 'keyring' or 'memory'.")
        from app.security.secrets import is_packaged_build

        if self.secret_backend == "memory" and is_packaged_build():  # noqa: S105
            raise ValueError("TM_SECRET_BACKEND=memory is not allowed in a packaged build.")
        if self.stt_model not in ("small", "large"):
            raise ValueError("TM_STT_MODEL must be 'small' or 'large'.")
        from app.ai.providers import validate_loopback_url
        from app.ai.types import AIError

        try:
            validate_loopback_url(self.ai_base_url)  # Ollama only on 127.0.0.1 / ::1
        except AIError as exc:
            raise ValueError(exc.message) from None
        return self

    @property
    def whisper_dir(self) -> Path:
        base = os.environ.get("LOCALAPPDATA") or str(Path.home() / "AppData" / "Local")
        return Path(base) / "Programs" / "whisper.cpp"

    @property
    def whisper_bin_path(self) -> Path:
        return self.whisper_bin or self.whisper_dir / "bin" / "Release" / "whisper-cli.exe"

    @property
    def whisper_model_file(self) -> Path:
        if self.whisper_model_path:
            return self.whisper_model_path
        name = (
            "ggml-large-v3-turbo-q5_0.bin" if self.stt_model == "large" else "ggml-small-q5_1.bin"
        )
        return self.whisper_dir / "models" / name

    @property
    def secret_tombstone_path(self) -> Path:
        return self.data_dir / "secret-tombstones.json"

    @property
    def stt_tmp_dir(self) -> Path:
        return self.data_dir / "stt-tmp"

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
