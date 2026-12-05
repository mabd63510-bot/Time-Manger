"""AI providers: ``none`` (AI off) and ``ollama`` (loopback only).

The interface is synchronous on purpose: FastAPI runs sync endpoints and sync generators in a
worker thread pool, and the Ollama client is plain stdlib ``urllib`` (no new dependency).
"""

from __future__ import annotations

import ipaddress
import json
import time
import urllib.error
import urllib.request
from collections.abc import Iterator
from typing import Any, Protocol, runtime_checkable
from urllib.parse import urlsplit

from app.ai.config import AIConfig
from app.ai.types import (
    AIError,
    Capability,
    ChatResult,
    ErrorKind,
    Message,
    ModelInfo,
    ProviderHealth,
    StreamEvent,
    ToolCall,
    ToolDef,
    Usage,
)


@runtime_checkable
class AIProvider(Protocol):
    name: str
    capabilities: frozenset[Capability]

    def chat(
        self,
        messages: list[Message],
        *,
        model: str | None = None,
        tools: list[ToolDef] | None = None,
        response_schema: dict[str, Any] | None = None,
        operation: str = "chat",
        temperature: float | None = None,
    ) -> ChatResult: ...

    def stream_chat(
        self,
        messages: list[Message],
        *,
        model: str | None = None,
        tools: list[ToolDef] | None = None,
        operation: str = "stream",
        temperature: float | None = None,
    ) -> Iterator[StreamEvent]: ...

    def embed(
        self, texts: list[str], *, model: str | None = None, operation: str = "embed"
    ) -> list[list[float]]: ...

    def health(self) -> ProviderHealth: ...

    def list_models(self) -> list[ModelInfo]: ...


# Speech providers: interfaces only in this phase (whisper.cpp / OS voices come later).
class STTProvider(Protocol):
    def transcribe(self, audio: bytes, *, language: str | None = None) -> str: ...


class TTSProvider(Protocol):
    def synthesize(self, text: str, *, language: str | None = None) -> bytes: ...


class NoneProvider:
    """AI is off. Every AI call fails with a clear ``ai_off`` error; nothing is faked."""

    name = "none"
    capabilities: frozenset[Capability] = frozenset()
    MESSAGE = "AI is turned off. Tasks, calendar and notes keep working without it."

    def _off(self) -> AIError:
        return AIError(ErrorKind.AI_OFF, self.MESSAGE)

    def chat(self, messages: list[Message], **_: Any) -> ChatResult:
        raise self._off()

    def stream_chat(self, messages: list[Message], **_: Any) -> Iterator[StreamEvent]:
        raise self._off()

    def embed(self, texts: list[str], **_: Any) -> list[list[float]]:
        raise self._off()

    def health(self) -> ProviderHealth:
        return ProviderHealth("none", False, self.MESSAGE)

    def list_models(self) -> list[ModelInfo]:
        return []


_ALLOWED_PATHS = frozenset({"/api/chat", "/api/embed", "/api/tags", "/api/ps", "/api/version"})


def validate_loopback_url(base_url: str) -> str:
    """Normalize a loopback http URL, or raise ``AIError(REFUSED_URL)``."""
    parts = urlsplit(base_url.strip())
    refused = AIError(ErrorKind.REFUSED_URL, "Ollama must be reached on 127.0.0.1 over http only.")
    if parts.scheme != "http" or parts.username or parts.password or not parts.hostname:
        raise refused
    if parts.path not in ("", "/") or parts.query or parts.fragment:
        raise refused
    host = parts.hostname
    try:  # only IP literals: a name ("localhost") could be resolved to something else
        if not ipaddress.ip_address(host).is_loopback:
            raise refused
    except ValueError:
        raise refused from None
    try:
        port = parts.port
    except ValueError:
        raise refused from None
    netloc = f"[{host}]" if ":" in host else host
    return f"http://{netloc}" + (f":{port}" if port else "")


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *_a: Any, **_k: Any) -> None:  # never follow redirects
        return None


class OllamaProvider:
    name = "ollama"
    capabilities = frozenset(
        {
            Capability.CHAT,
            Capability.STREAM,
            Capability.TOOLS,
            Capability.JSON_SCHEMA,
            Capability.EMBEDDINGS,
        }
    )

    def __init__(self, config: AIConfig) -> None:
        self.config = config
        for name in ("timeout_s", "health_timeout_s", "max_stream_seconds"):
            if getattr(config, name) <= 0:
                raise AIError(ErrorKind.UNSUPPORTED, f"{name} must be greater than zero.")
        if (
            config.num_ctx <= 0
            or config.num_predict_chat <= 0
            or config.num_predict_extraction <= 0
        ):
            raise AIError(ErrorKind.UNSUPPORTED, "Context and prediction limits must be positive.")
        self.base_url = validate_loopback_url(config.base_url)  # refuses non-loopback
        # No proxies (a proxy would take the request off the machine), no redirects.
        self._opener = urllib.request.build_opener(urllib.request.ProxyHandler({}), _NoRedirect())

    # -- transport ---------------------------------------------------------------------------
    def _open(self, path: str, body: dict[str, Any] | None, timeout: float) -> Any:
        if path not in _ALLOWED_PATHS:
            raise AIError(ErrorKind.UNSUPPORTED, "Endpoint not allowed.")
        data = None if body is None else json.dumps(body).encode()
        req = urllib.request.Request(  # noqa: S310  (scheme and host validated above)
            self.base_url + path,
            data=data,
            method="GET" if body is None else "POST",
            headers={"Content-Type": "application/json", "Accept": "application/json"},
        )
        try:
            return self._opener.open(req, timeout=timeout)  # noqa: S310
        except urllib.error.HTTPError as exc:
            if exc.code == 404:
                raise AIError(ErrorKind.MODEL_MISSING, "Model or endpoint not found.") from None
            raise AIError(ErrorKind.BAD_RESPONSE, f"Ollama returned HTTP {exc.code}.") from None
        except TimeoutError:
            raise AIError(ErrorKind.TIMEOUT, "Ollama did not answer in time.") from None
        except (urllib.error.URLError, OSError) as exc:
            if isinstance(getattr(exc, "reason", None), TimeoutError):
                raise AIError(ErrorKind.TIMEOUT, "Ollama did not answer in time.") from None
            raise AIError(ErrorKind.UNAVAILABLE, "Ollama is not reachable on 127.0.0.1.") from None

    def _json(self, path: str, body: dict[str, Any] | None, timeout: float) -> dict[str, Any]:
        resp = self._open(path, body, timeout)
        try:
            with resp:
                out = json.loads(resp.read().decode("utf-8"))
        except TimeoutError:
            raise AIError(ErrorKind.TIMEOUT, "Ollama did not answer in time.") from None
        except (ValueError, OSError):
            raise AIError(ErrorKind.BAD_RESPONSE, "Ollama sent an unreadable response.") from None
        if not isinstance(out, dict):
            raise AIError(ErrorKind.BAD_RESPONSE, "Ollama sent an unexpected response.")
        return out

    # -- payloads ----------------------------------------------------------------------------
    @staticmethod
    def _wire_message(m: Message) -> dict[str, Any]:
        out: dict[str, Any] = {"role": m.role, "content": m.content}
        if m.tool_calls:
            out["tool_calls"] = [
                {"function": {"name": c.name, "arguments": c.arguments}} for c in m.tool_calls
            ]
        if m.role == "tool" and m.name:
            out["tool_name"] = m.name
        return out

    def _chat_body(
        self,
        messages: list[Message],
        model: str | None,
        tools: list[ToolDef] | None,
        schema: dict[str, Any] | None,
        stream: bool,
        temperature: float | None,
        operation: str = "chat",
    ) -> dict[str, Any]:
        cfg = self.config
        limit = cfg.num_predict_extraction if schema is not None else cfg.num_predict_chat
        body: dict[str, Any] = {
            "model": model or cfg.chat_model,
            "messages": [self._wire_message(m) for m in messages],
            "stream": stream,
            "think": cfg.think,
            "keep_alive": cfg.keep_alive,
            "options": {
                "num_ctx": cfg.num_ctx,  # always set: Ollama's default is too small
                "num_predict": limit,  # generation is always bounded
                "temperature": cfg.temperature if temperature is None else temperature,
            },
        }
        if tools:
            body["tools"] = [
                {
                    "type": "function",
                    "function": {
                        "name": t.name,
                        "description": t.description,
                        "parameters": t.parameters,
                    },
                }
                for t in tools
            ]
        if schema is not None:
            body["format"] = schema
        return body

    @staticmethod
    def _calls(msg: dict[str, Any]) -> tuple[ToolCall, ...]:
        calls: list[ToolCall] = []
        for i, c in enumerate(msg.get("tool_calls") or []):
            fn = c.get("function") or {}
            args = fn.get("arguments")
            if isinstance(args, str):
                try:
                    args = json.loads(args)
                except ValueError:
                    args = {}
            if not isinstance(args, dict):
                args = {}
            calls.append(ToolCall(name=str(fn.get("name", "")), arguments=args, id=f"call_{i}"))
        return tuple(calls)

    # -- interface ---------------------------------------------------------------------------
    def chat(
        self,
        messages: list[Message],
        *,
        model: str | None = None,
        tools: list[ToolDef] | None = None,
        response_schema: dict[str, Any] | None = None,
        operation: str = "chat",
        temperature: float | None = None,
    ) -> ChatResult:
        body = self._chat_body(
            messages, model, tools, response_schema, False, temperature, operation
        )
        t0 = time.perf_counter()
        out = self._json("/api/chat", body, self.config.timeout_s)
        latency = (time.perf_counter() - t0) * 1000
        msg = out.get("message") or {}
        return ChatResult(
            content=str(msg.get("content") or ""),
            tool_calls=self._calls(msg),
            usage=Usage(int(out.get("prompt_eval_count") or 0), int(out.get("eval_count") or 0)),
            model=str(out.get("model") or body["model"]),
            latency_ms=latency,
            ttft_ms=None,  # not observable without streaming
            done_reason=out.get("done_reason"),
        )

    def stream_chat(
        self,
        messages: list[Message],
        *,
        model: str | None = None,
        tools: list[ToolDef] | None = None,
        operation: str = "stream",
        temperature: float | None = None,
    ) -> Iterator[StreamEvent]:
        body = self._chat_body(messages, model, tools, None, True, temperature, operation)
        t0 = time.perf_counter()
        resp = self._open("/api/chat", body, self.config.timeout_s)
        parts: list[str] = []
        calls: list[ToolCall] = []
        ttft: float | None = None
        final: dict[str, Any] = {}
        total = 0
        try:
            with resp:
                for raw in resp:
                    if time.perf_counter() - t0 > self.config.max_stream_seconds:
                        raise AIError(ErrorKind.TIMEOUT, "The model took too long and was stopped.")
                    line = raw.strip()
                    if not line:
                        continue
                    try:
                        chunk = json.loads(line)
                    except ValueError:
                        raise AIError(ErrorKind.BAD_RESPONSE, "Unreadable stream chunk.") from None
                    if chunk.get("error"):
                        raise AIError(ErrorKind.BAD_RESPONSE, "Ollama reported an error.")
                    msg = chunk.get("message") or {}
                    text = str(msg.get("content") or "")
                    if text:
                        if ttft is None:
                            ttft = (time.perf_counter() - t0) * 1000
                        total += len(text)
                        if total > self.config.max_stream_chars:
                            final = {"done_reason": "length"}  # stop reading; the with closes it
                            break
                        parts.append(text)
                        yield StreamEvent("delta", text=text)
                    for c in self._calls(msg):
                        call = ToolCall(c.name, c.arguments, f"call_{len(calls)}")
                        calls.append(call)
                        yield StreamEvent("tool_call", tool_call=call)
                    if chunk.get("done"):
                        final = chunk
        except TimeoutError:
            raise AIError(ErrorKind.TIMEOUT, "Ollama did not answer in time.") from None
        except OSError:
            raise AIError(ErrorKind.UNAVAILABLE, "Connection to Ollama was lost.") from None
        finally:
            resp.close()  # also when the consumer closes the generator early
        result = ChatResult(
            content="".join(parts),
            tool_calls=tuple(calls),
            usage=Usage(
                int(final.get("prompt_eval_count") or 0), int(final.get("eval_count") or 0)
            ),
            model=str(final.get("model") or body["model"]),
            latency_ms=(time.perf_counter() - t0) * 1000,
            ttft_ms=ttft,
            done_reason=final.get("done_reason"),
        )
        yield StreamEvent("done", result=result)

    def embed(
        self, texts: list[str], *, model: str | None = None, operation: str = "embed"
    ) -> list[list[float]]:
        body = {
            "model": model or self.config.embedding_model,
            "input": texts,
            "keep_alive": self.config.keep_alive,
            "options": {"num_ctx": min(self.config.num_ctx, 8192)},
        }
        out = self._json("/api/embed", body, self.config.timeout_s)
        embs = out.get("embeddings")
        if not isinstance(embs, list) or len(embs) != len(texts):
            raise AIError(ErrorKind.BAD_RESPONSE, "Embedding response had the wrong shape.")
        return [[float(x) for x in e] for e in embs]

    def list_models(self) -> list[ModelInfo]:
        out = self._json("/api/tags", None, self.config.health_timeout_s)
        return [
            ModelInfo(str(m.get("name", "")), int(m.get("size") or 0))
            for m in out.get("models") or []
        ]

    def running_models(self) -> list[dict[str, Any]]:
        """Loaded models with memory use (``/api/ps``); used by the benchmark harness."""
        return list(self._json("/api/ps", None, self.config.health_timeout_s).get("models") or [])

    def health(self) -> ProviderHealth:
        try:
            models = tuple(self.list_models())
        except AIError as exc:
            return ProviderHealth("ollama", False, exc.message)
        return ProviderHealth("ollama", True, "Ollama is reachable.", models)


def create_provider(config: AIConfig) -> AIProvider:
    if config.provider == "none":
        return NoneProvider()
    if config.provider == "ollama":
        return OllamaProvider(config)
    raise AIError(ErrorKind.UNSUPPORTED, f"Unknown AI provider '{config.provider}'.")
