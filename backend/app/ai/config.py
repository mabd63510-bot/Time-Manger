"""AI configuration. Provider and model names are configuration, not code (R-141)."""

from __future__ import annotations

import os
from dataclasses import dataclass


@dataclass(frozen=True)
class AIConfig:
    provider: str = "none"  # "none" | "ollama"
    base_url: str = "http://127.0.0.1:11434"
    chat_model: str = "qwen3.5:4b-q4_K_M"
    extraction_model: str = "qwen3:4b-instruct-2507-q4_K_M"
    embedding_model: str = "bge-m3"
    num_ctx: int = 8192  # always sent to Ollama; sized for a 6 GB GPU
    keep_alive: str = "5m"
    timeout_s: float = 120.0
    health_timeout_s: float = 3.0
    temperature: float = 0.2
    think: bool = False  # reasoning traces off: faster, fewer tokens

    @classmethod
    def from_env(cls, env: dict[str, str] | None = None) -> AIConfig:
        e = dict(os.environ) if env is None else env
        d = cls()

        def pick(key: str, default: str) -> str:
            return e.get(f"TM_AI_{key}", default)

        return cls(
            provider=pick("PROVIDER", d.provider).lower(),
            base_url=pick("BASE_URL", d.base_url),
            chat_model=pick("CHAT_MODEL", d.chat_model),
            extraction_model=pick("EXTRACTION_MODEL", d.extraction_model),
            embedding_model=pick("EMBEDDING_MODEL", d.embedding_model),
            num_ctx=int(pick("NUM_CTX", str(d.num_ctx))),
            keep_alive=pick("KEEP_ALIVE", d.keep_alive),
            timeout_s=float(pick("TIMEOUT_S", str(d.timeout_s))),
            health_timeout_s=float(pick("HEALTH_TIMEOUT_S", str(d.health_timeout_s))),
            temperature=float(pick("TEMPERATURE", str(d.temperature))),
            think=pick("THINK", "false").lower() in {"1", "true", "yes"},
        )
