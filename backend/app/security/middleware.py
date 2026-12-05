"""Pure-ASGI guards for the local API: Host, Origin, body size, token and client header."""

import json
import secrets
from collections.abc import Awaitable, Callable, MutableMapping
from typing import Any

from app.config import Settings

Scope = MutableMapping[str, Any]
Receive = Callable[[], Awaitable[MutableMapping[str, Any]]]
Send = Callable[[MutableMapping[str, Any]], Awaitable[None]]
ASGIApp = Callable[[Scope, Receive, Send], Awaitable[None]]

HEALTH_PATH = "/api/v1/health"
UPLOAD_PATH = "/api/v1/imports/files"
TRANSCRIBE_PATH = "/api/v1/ai/transcribe"
UPLOAD_OVERHEAD = 4096
CLIENT_HEADER = b"x-time-manger-client"
CLIENT_VALUE = b"web"


async def _close_ws(receive: Receive, send: Send) -> None:
    """WebSockets are not part of this API: refuse with policy-violation (1008)."""
    await receive()
    await send({"type": "websocket.close", "code": 1008})


class BodyTooLarge(Exception):
    pass


async def _reply(send: Send, status: int, code: str, message: str) -> None:
    body = json.dumps({"error": {"code": code, "message": message, "details": None}}).encode()
    headers = [(b"content-type", b"application/json"), (b"content-length", str(len(body)).encode())]
    if status == 401:
        headers.append((b"www-authenticate", b"Bearer"))
    await send({"type": "http.response.start", "status": status, "headers": headers})
    await send({"type": "http.response.body", "body": body})


def _header(scope: Scope, name: bytes) -> bytes | None:
    for k, v in scope.get("headers", []):
        if k == name:
            return v
    return None


class GuardMiddleware:
    """Outermost: rejects bad Host (DNS rebinding), foreign Origin and oversized bodies."""

    def __init__(self, app: ASGIApp, settings: Settings) -> None:
        self.app = app
        self.hosts = settings.allowed_hosts
        self.origins = set(settings.origins)
        self.max_body = settings.max_body_bytes
        self.max_upload = settings.max_upload_bytes + UPLOAD_OVERHEAD
        self.max_audio = settings.stt_max_bytes + UPLOAD_OVERHEAD
        self.forwarded = settings.forwarded_hosts

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] == "websocket":
            await _close_ws(receive, send)
            return
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        host = (_header(scope, b"host") or b"").decode("latin-1").lower()
        if host not in self.hosts:
            await _reply(send, 400, "invalid_host", "Host header not allowed.")
            return
        fwd = _header(scope, b"x-forwarded-host")
        if fwd is not None:
            values = [v.strip().lower() for v in fwd.decode("latin-1").split(",")]
            if not all(v in self.forwarded for v in values):
                await _reply(send, 400, "invalid_forwarded_host", "X-Forwarded-Host not allowed.")
                return
        origin = _header(scope, b"origin")
        if origin is not None and origin.decode("latin-1") not in self.origins:
            await _reply(send, 403, "origin_not_allowed", "Origin not allowed.")
            return
        # Only the file-upload and audio endpoints may carry a large body (their own limits).
        is_upload = scope["method"] == "POST" and scope["path"] == UPLOAD_PATH
        is_audio = scope["method"] == "POST" and scope["path"] == TRANSCRIBE_PATH
        max_body = self.max_upload if is_upload else self.max_audio if is_audio else self.max_body
        length = _header(scope, b"content-length")
        if length is not None and length.isdigit() and int(length) > max_body:
            await _reply(send, 413, "payload_too_large", "Request body too large.")
            return

        received = 0
        started = False
        too_large = False

        async def limited_receive() -> MutableMapping[str, Any]:
            nonlocal received, too_large
            message = await receive()
            if message["type"] == "http.request":
                received += len(message.get("body", b""))
                if received > max_body:
                    too_large = True
                    raise BodyTooLarge
            return message

        async def tracking_send(message: MutableMapping[str, Any]) -> None:
            nonlocal started
            if too_large:
                # The framework may have turned our abort into a 400; always answer 413.
                if not started:
                    started = True
                    await _reply(send, 413, "payload_too_large", "Request body too large.")
                return
            if message["type"] == "http.response.start":
                started = True
            await send(message)

        try:
            await self.app(scope, limited_receive, tracking_send)
        except BodyTooLarge:
            if not started:
                await _reply(send, 413, "payload_too_large", "Request body too large.")


class AuthMiddleware:
    """Requires the session token and client header on every /api request except health."""

    def __init__(self, app: ASGIApp, token: str) -> None:
        self.app = app
        self.token = token.encode()

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] == "websocket":
            await _close_ws(receive, send)
            return
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        path: str = scope["path"]
        needs_auth = path.startswith("/api") and path != HEALTH_PATH
        if needs_auth and scope["method"] != "OPTIONS":  # preflights carry no credentials
            auth = (_header(scope, b"authorization") or b"").decode("latin-1")
            scheme, _, supplied = auth.partition(" ")
            if scheme.lower() != "bearer" or not secrets.compare_digest(
                supplied.strip().encode(), self.token
            ):
                await _reply(send, 401, "unauthorized", "Missing or invalid session token.")
                return
            if _header(scope, CLIENT_HEADER) != CLIENT_VALUE:
                await _reply(send, 403, "client_header_required",
                             "X-Time-Manger-Client: web header is required.")  # fmt: skip
                return
        await self.app(scope, receive, send)
