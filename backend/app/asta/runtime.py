"""Builds the ASTA runtime for ``create_app`` (provider, stores, adapters, router, STT)."""

from __future__ import annotations

import threading
import time
from dataclasses import dataclass, field

from fastapi import FastAPI

from app.ai.config import AIConfig
from app.ai.metrics import MeteredProvider
from app.ai.providers import AIProvider, create_provider
from app.ai.router import AIRuntime, build_ai
from app.ai.speech import (
    ClientTTS,
    NoneSTT,
    SpeechConfigError,
    STTProvider,
    WhisperCppSTT,
)
from app.asta.adapter import AppAstaServices, LazyMemoryStore
from app.asta.stores import SqlConversationStore, SqlMetricsSink, SqlPendingStore
from app.config import Settings
from app.services.base import Ctx
from app.services.preferences import PreferencesService

HEALTH_TTL_S = 15.0


def ai_config_from(settings: Settings) -> AIConfig:
    return AIConfig(
        provider=settings.ai_provider,
        base_url=settings.ai_base_url,
        chat_model=settings.ai_chat_model,
        extraction_model=settings.ai_extraction_model,
        embedding_model=settings.ai_embedding_model,
        num_ctx=settings.ai_num_ctx,
        keep_alive=settings.ai_keep_alive,
        timeout_s=settings.ai_timeout_s,
    )


@dataclass
class AstaRuntime:
    config: AIConfig
    ai: AIRuntime
    provider: AIProvider  # metered: every call is recorded
    memory: LazyMemoryStore
    stt: STTProvider
    tts: ClientTTS = field(default_factory=ClientTTS)
    extract_lock: threading.Lock = field(default_factory=threading.Lock)
    _health: tuple[float, str] | None = None

    @property
    def enabled(self) -> bool:
        return self.provider.name != "none"

    def health_label(self) -> str:
        """``not_connected`` (AI off), ``connected``, ``unreachable`` or ``model_missing``."""
        if not self.enabled:
            return "not_connected"
        now = time.monotonic()
        if self._health is not None and now - self._health[0] < HEALTH_TTL_S:
            return self._health[1]
        h = self.provider.health()
        label = "connected"
        if not h.ok:
            label = "unreachable"
        elif self.provider.name == "ollama":
            installed = {m.name for m in h.models}
            if self.config.chat_model not in installed:
                label = "model_missing"
        self._health = (now, label)
        return label

    def close(self) -> None:
        self.memory.close()


def build_stt(settings: Settings) -> STTProvider:
    if settings.stt_provider == "whisper_cpp":
        try:
            stt = WhisperCppSTT(
                settings.whisper_bin_path,
                settings.whisper_model_file,
                settings.stt_tmp_dir,
                timeout_s=settings.stt_timeout_seconds,
                max_bytes=settings.stt_max_bytes,
                max_seconds=settings.stt_max_seconds,
                threads=settings.stt_threads,
                data_dir=settings.data_dir,
            )
        except SpeechConfigError as exc:  # unsafe paths: speech stays off, the app still starts
            return NoneSTT(reason=str(exc))
        stt.sweep_stale(0)  # nothing from an earlier run is needed
        return stt
    return NoneSTT()


def build_runtime(
    app: FastAPI,
    settings: Settings,
    *,
    provider: AIProvider | None = None,
    stt: STTProvider | None = None,
) -> AstaRuntime:
    config = ai_config_from(settings)
    base = provider or create_provider(config)
    st = app.state

    def ws() -> str:
        return str(st.workspace_id)

    sink = SqlMetricsSink(st.engine, ws, st.clock)
    metered = MeteredProvider(base, sink)
    embedder = None
    if base.name != "none" and settings.ai_use_embeddings:

        def embedder(texts: list[str]) -> list[list[float]]:
            return metered.embed(texts, model=config.embedding_model)

    memory = LazyMemoryStore(settings.db_path, embedder, config.embedding_model)
    services = AppAstaServices(st, memory)

    def timezone_fn() -> str:
        from sqlalchemy.orm import Session

        with Session(st.engine, expire_on_commit=False) as s:
            return PreferencesService(Ctx(s, ws(), st.clock)).get().timezone

    ai = build_ai(
        services,  # type: ignore[arg-type]
        config=config,
        provider=base,
        sink=sink,
        pending=SqlPendingStore(st.engine, ws, st.clock),
        conversations=SqlConversationStore(st.engine, ws, st.clock),
        memory_store=memory,  # type: ignore[arg-type]
        now_fn=lambda: st.clock.now(),
        timezone_fn=timezone_fn,
    )
    return AstaRuntime(config, ai, ai.provider, memory, stt or build_stt(settings))


__all__ = ["AstaRuntime", "ai_config_from", "build_runtime", "build_stt"]
