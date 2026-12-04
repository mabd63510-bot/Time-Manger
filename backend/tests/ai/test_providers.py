import json
import threading
from http.server import BaseHTTPRequestHandler, HTTPServer

import pytest

from app.ai.config import AIConfig
from app.ai.metrics import InMemoryMetricsSink, MeteredProvider
from app.ai.providers import NoneProvider, OllamaProvider, create_provider, validate_loopback_url
from app.ai.types import AIError, ErrorKind, Message, ToolDef

from .conftest import FakeProvider, reply


def test_none_provider_is_explicitly_off():
    p = NoneProvider()
    assert p.health().ok is False
    with pytest.raises(AIError) as e:
        p.chat([Message("user", "hi")])
    assert e.value.kind == ErrorKind.AI_OFF
    with pytest.raises(AIError):
        list(p.stream_chat([Message("user", "hi")]))
    with pytest.raises(AIError):
        p.embed(["x"])
    assert p.list_models() == []


def test_default_config_is_none_provider():
    assert AIConfig().provider == "none"
    assert isinstance(create_provider(AIConfig()), NoneProvider)


@pytest.mark.parametrize(
    "url",
    [
        "http://127.0.0.1:11434",
        "http://localhost:11434/",
        "http://[::1]:11434",
        "http://127.5.5.5:1",
    ],
)
def test_loopback_urls_accepted(url):
    assert validate_loopback_url(url).startswith("http://")


@pytest.mark.parametrize(
    "url",
    [
        "http://0.0.0.0:11434",
        "http://192.168.1.10:11434",
        "http://10.0.0.1",
        "http://example.com",
        "https://127.0.0.1:11434",
        "http://127.0.0.1@evil.example:80",
        "http://user:pw@127.0.0.1",
        "http://127.0.0.1:11434/api",
        "ftp://127.0.0.1",
        "",
        "http://localhost.evil.com",
    ],
)
def test_non_loopback_urls_refused(url):
    with pytest.raises(AIError) as e:
        validate_loopback_url(url)
    assert e.value.kind == ErrorKind.REFUSED_URL


def test_ollama_provider_refuses_remote_base_url():
    with pytest.raises(AIError):
        OllamaProvider(AIConfig(provider="ollama", base_url="http://8.8.8.8:11434"))


class _Handler(BaseHTTPRequestHandler):
    seen: list[dict] = []

    def log_message(self, *a):
        pass

    def _send(self, obj, code=200):
        data = json.dumps(obj).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):  # noqa: N802
        if self.path == "/api/tags":
            self._send({"models": [{"name": "m1", "size": 5}]})
        elif self.path == "/redirect":
            self.send_response(302)
            self.send_header("Location", "http://example.invalid/")
            self.end_headers()
        else:
            self._send({}, 404)

    def do_POST(self):  # noqa: N802
        body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        _Handler.seen.append({"path": self.path, "body": body})
        if self.path == "/api/embed":
            self._send({"embeddings": [[1.0, 0.0] for _ in body["input"]]})
        elif self.path == "/api/chat" and body["stream"]:
            chunks = [
                {"message": {"content": "He"}, "done": False},
                {"message": {"content": "llo"}, "done": False},
                {
                    "message": {
                        "content": "",
                        "tool_calls": [
                            {"function": {"name": "list_tasks", "arguments": {"limit": 3}}}
                        ],
                    },
                    "done": False,
                },
                {
                    "message": {"content": ""},
                    "done": True,
                    "model": "m1",
                    "prompt_eval_count": 12,
                    "eval_count": 7,
                    "done_reason": "stop",
                },
            ]
            payload = "".join(json.dumps(c) + "\n" for c in chunks).encode()
            self.send_response(200)
            self.send_header("Content-Length", str(len(payload)))
            self.end_headers()
            self.wfile.write(payload)
        elif self.path == "/api/chat":
            self._send(
                {
                    "message": {"content": '{"a":1}'},
                    "model": "m1",
                    "prompt_eval_count": 3,
                    "eval_count": 2,
                    "done_reason": "stop",
                }
            )
        else:
            self._send({}, 404)


@pytest.fixture
def server():
    _Handler.seen = []
    srv = HTTPServer(("127.0.0.1", 0), _Handler)
    t = threading.Thread(target=srv.serve_forever, daemon=True)
    t.start()
    yield f"http://127.0.0.1:{srv.server_port}"
    srv.shutdown()
    srv.server_close()


def _provider(url: str) -> OllamaProvider:
    return OllamaProvider(AIConfig(provider="ollama", base_url=url, num_ctx=4096, keep_alive="2m"))


def test_ollama_chat_payload_sets_num_ctx_keep_alive_and_schema(server):
    p = _provider(server)
    tool = ToolDef("t", "d", {"type": "object", "properties": {}})
    res = p.chat([Message("user", "x")], tools=[tool], response_schema={"type": "object"})
    body = _Handler.seen[-1]["body"]
    assert body["options"]["num_ctx"] == 4096
    assert body["keep_alive"] == "2m"
    assert body["format"] == {"type": "object"}
    assert body["tools"][0]["function"]["name"] == "t"
    assert body["think"] is False
    assert (res.usage.prompt_tokens, res.usage.completion_tokens) == (3, 2)


def test_ollama_stream_collects_text_tools_usage_and_ttft(server):
    events = list(_provider(server).stream_chat([Message("user", "x")]))
    assert [e.kind for e in events] == ["delta", "delta", "tool_call", "done"]
    done = events[-1].result
    assert done.content == "Hello"
    assert done.tool_calls[0].name == "list_tasks"
    assert done.tool_calls[0].arguments == {"limit": 3}
    assert done.usage.prompt_tokens == 12 and done.usage.completion_tokens == 7
    assert done.ttft_ms is not None and done.ttft_ms <= done.latency_ms


def test_ollama_health_embed_and_models(server):
    p = _provider(server)
    assert p.health().ok and p.list_models()[0].name == "m1"
    assert p.embed(["a", "b"]) == [[1.0, 0.0], [1.0, 0.0]]


def test_ollama_unreachable_is_reported_not_raised_in_health():
    p = _provider("http://127.0.0.1:9")  # nothing listens here
    h = p.health()
    assert h.ok is False
    with pytest.raises(AIError) as e:
        p.chat([Message("user", "x")])
    assert e.value.kind == ErrorKind.UNAVAILABLE


def test_disallowed_endpoint_and_redirects_are_blocked(server):
    p = _provider(server)
    with pytest.raises(AIError) as e:
        p._open("/api/pull", {}, 1)
    assert e.value.kind == ErrorKind.UNSUPPORTED
    with pytest.raises(AIError):  # redirect is never followed
        p._open("/redirect", None, 1)


def test_metrics_recorded_for_success_and_error_without_text():
    sink = InMemoryMetricsSink()
    ok = MeteredProvider(FakeProvider(reply("hello", ptok=11, ctok=4)), sink)
    ok.chat([Message("user", "secret words")], model="m")
    bad = MeteredProvider(FakeProvider(AIError(ErrorKind.TIMEOUT, "slow")), sink)
    with pytest.raises(AIError):
        bad.chat([Message("user", "x")], model="m")
    m_bad, m_ok = sink.recent()
    assert (m_ok.prompt_tokens, m_ok.completion_tokens, m_ok.model) == (11, 4, "fake")
    assert m_ok.error_kind is None and m_ok.ttft_ms == 0.5
    assert m_bad.error_kind == "timeout"
    assert "secret" not in json.dumps([m_ok.as_dict(), m_bad.as_dict()])
    assert sink.summary()["errors"] == 1


def test_metrics_for_streaming_closed_early_is_marked_aborted():
    sink = InMemoryMetricsSink()
    p = MeteredProvider(FakeProvider(reply("abc")), sink)
    gen = p.stream_chat([Message("user", "x")])
    next(gen)
    gen.close()
    assert sink.recent()[0].error_kind == "aborted"
