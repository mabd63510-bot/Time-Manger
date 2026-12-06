"""In-process bridge between the Capacitor plugin (Kotlin) and the backend ASGI app.

No TCP listener: ``request`` builds an ASGI scope and calls the FastAPI app object directly.
The session token never leaves this process: it is read from ``app.state`` and injected here, and any
``Authorization`` header supplied by the page is dropped (same contract as the desktop proxy).

If the backend cannot be imported (today: ``pydantic_core`` has no Android wheel), ``start`` records the
reason and serves a tiny Starlette fallback app so the shell, the bridge and the measurements still work.
"""

import asyncio
import importlib
import json
import os
import sqlite3
import sys
import threading
import time

_state = {"app": None, "loop": None, "core": False, "error": None, "token": None, "startup_ms": None}
_lock = threading.Lock()
HOST = "127.0.0.1:8000"
ORIGIN = "https://localhost"
DROP_REQUEST_HEADERS = {"authorization", "host", "x-forwarded-host", "cookie", "content-length"}


def _fallback_app():
    from starlette.applications import Starlette
    from starlette.responses import JSONResponse
    from starlette.routing import Route

    async def health(_request):
        return JSONResponse({"status": "ok", "core": False, "reason": _state["error"]})

    async def unavailable(_request):
        return JSONResponse(
            {"error": {"code": "core_unavailable", "message": "Backend core is not available on this build.",
                       "details": _state["error"]}},
            status_code=503,
        )

    return Starlette(routes=[
        Route("/api/v1/health", health),
        Route("/api/v1/{rest:path}", unavailable, methods=["GET", "POST", "PATCH", "PUT", "DELETE"]),
    ])


def _loop_thread(ready):
    loop = asyncio.new_event_loop()
    asyncio.set_event_loop(loop)
    _state["loop"] = loop
    ready.set()
    loop.run_forever()


async def _lifespan_startup(app):
    """Drive ASGI lifespan startup; the app keeps running until process exit."""
    q_in = asyncio.Queue()
    started = asyncio.get_running_loop().create_future()

    async def receive():
        return await q_in.get()

    async def send(message):
        if message["type"] == "lifespan.startup.complete" and not started.done():
            started.set_result(None)
        elif message["type"] == "lifespan.startup.failed" and not started.done():
            started.set_exception(RuntimeError(message.get("message", "startup failed")))

    await q_in.put({"type": "lifespan.startup"})
    task = asyncio.ensure_future(app({"type": "lifespan", "asgi": {"version": "3.0"}}, receive, send))
    _state["lifespan_task"] = task
    _state["lifespan_in"] = q_in
    await asyncio.wait_for(started, 60)


def start(data_dir):
    """Start the loop thread, import the backend, run lifespan. Returns a JSON status string."""
    with _lock:
        if _state["app"] is not None:
            return status()
        t0 = time.perf_counter()
        os.makedirs(data_dir, exist_ok=True)
        os.environ.update({
            "TM_DATA_DIR": data_dir,
            "TM_ENFORCE_ACL": "false",          # app-private storage is the sandbox; no extra principals
            "TM_SECRET_BACKEND": "memory",      # no OS keyring; Android Keystore adapter is future work
            "TM_ALLOWED_ORIGINS": ORIGIN,
            "TM_ALLOWED_FORWARDED_HOSTS": "localhost",
            "TM_FEED_POLL_SECONDS": "0",        # no background polling in the spike
            "TM_AI_PROVIDER": "none",
        })
        ready = threading.Event()
        threading.Thread(target=_loop_thread, args=(ready,), daemon=True, name="tm-asgi").start()
        ready.wait()
        try:
            main = importlib.import_module("app.main")
            app = main.create_app()
            _state["core"] = True
        except Exception as exc:  # noqa: BLE001 - the reason is the measurement
            _state["error"] = f"{type(exc).__name__}: {exc}"[:500]
            app = _fallback_app()
        _state["app"] = app
        fut = asyncio.run_coroutine_threadsafe(_lifespan_startup(app), _state["loop"])
        try:
            fut.result(90)
        except Exception as exc:  # noqa: BLE001
            _state["error"] = f"lifespan: {type(exc).__name__}: {exc}"[:500]
            _state["core"] = False
        _state["token"] = getattr(getattr(app, "state", None), "session_token", None)
        _state["startup_ms"] = round((time.perf_counter() - t0) * 1000)
        return status()


def status():
    return json.dumps({
        "ready": _state["app"] is not None,
        "core": _state["core"],
        "error": _state["error"],
        "startup_ms": _state["startup_ms"],
        "python": sys.version.split()[0],
    })


async def _call(method, path, headers, body):
    app = _state["app"]
    path_only, _, query = path.partition("?")
    hdrs = [(b"host", HOST.encode())]
    for k, v in headers.items():
        if k.lower() not in DROP_REQUEST_HEADERS:
            hdrs.append((k.lower().encode("latin-1"), str(v).encode("latin-1")))
    if _state["token"]:
        hdrs.append((b"authorization", f"Bearer {_state['token']}".encode()))
    hdrs.append((b"content-length", str(len(body)).encode()))
    scope = {
        "type": "http", "asgi": {"version": "3.0"}, "http_version": "1.1", "method": method.upper(),
        "scheme": "http", "path": path_only, "raw_path": path_only.encode(), "query_string": query.encode(),
        "root_path": "", "headers": hdrs, "client": ("127.0.0.1", 0), "server": ("127.0.0.1", 8000),
        "state": {},
    }
    sent = False
    out = {"status": 500, "headers": [], "body": bytearray()}

    async def receive():
        nonlocal sent
        if not sent:
            sent = True
            return {"type": "http.request", "body": body, "more_body": False}
        await asyncio.sleep(3600)
        return {"type": "http.disconnect"}

    async def send(message):
        if message["type"] == "http.response.start":
            out["status"] = message["status"]
            out["headers"] = [(k.decode("latin-1"), v.decode("latin-1")) for k, v in message["headers"]]
        elif message["type"] == "http.response.body":
            out["body"].extend(message.get("body", b""))

    await app(scope, receive, send)
    return out


def request(method, path, headers_json, body_b64):
    """Called from Kotlin. ``body_b64`` is base64; returns a JSON string with a base64 body."""
    import base64

    body = base64.b64decode(body_b64 or "")
    return _request(method, path, headers_json, body)


def _request(method, path, headers_json, body):
    import base64

    if _state["app"] is None:
        return json.dumps({"status": 503, "headers": [["content-type", "application/json"]],
                           "body": base64.b64encode(b'{"error":{"code":"core_starting","message":"Starting","details":null}}').decode()})
    headers = json.loads(headers_json) if headers_json else {}
    fut = asyncio.run_coroutine_threadsafe(_call(method, path, headers, body), _state["loop"])
    out = fut.result(120)
    return json.dumps({"status": out["status"], "headers": out["headers"],
                       "body": base64.b64encode(bytes(out["body"])).decode()})


def self_test():
    """Facts about the runtime: native modules, sqlite and FTS5. JSON string."""
    res = {"python": sys.version.split()[0], "platform": sys.platform, "sqlite": sqlite3.sqlite_version}
    con = sqlite3.connect(":memory:")
    try:
        con.execute("create virtual table t using fts5(a)")
        con.execute("insert into t values ('hello world')")
        res["fts5"] = con.execute("select count(*) from t where t match 'hello'").fetchone()[0] == 1
    except Exception as exc:  # noqa: BLE001
        res["fts5"] = f"unavailable: {exc}"
    finally:
        con.close()
    mods = {}
    for name in ("starlette", "fastapi", "pydantic", "pydantic_core", "pydantic_settings", "sqlalchemy", "alembic",
                 "lxml.etree", "dateutil", "pypdf", "icalendar", "docx", "openpyxl", "pptx", "PIL", "keyring"):
        try:
            m = importlib.import_module(name)
            mods[name] = getattr(m, "__version__", "ok")
        except Exception as exc:  # noqa: BLE001
            mods[name] = f"missing: {type(exc).__name__}"
    res["modules"] = mods
    return json.dumps(res)


def import_text(text, title):
    """Used by the share and notification receivers: POST /api/v1/imports/text (untrusted data)."""
    body = json.dumps({"kind": "pasted_text", "title": title, "text": text}).encode()
    return _request("POST", "/api/v1/imports/text",
                    json.dumps({"content-type": "application/json", "x-time-manger-client": "web",
                                "origin": ORIGIN}), body)
