"""Voice: WAV validation, whisper.cpp argument list, temp file hygiene and the endpoint."""

import io
import os
import struct
import subprocess
import wave
from pathlib import Path

import pytest
from conftest import auth_headers
from fastapi.testclient import TestClient
from util import P

from app.ai import speech
from app.ai.speech import SpeechError, WhisperCppSTT, clean_transcript, validate_wav
from app.main import create_app


def wav(seconds=1.0, rate=16000, channels=1, width=2, amp=1000) -> bytes:
    buf = io.BytesIO()
    with wave.open(buf, "wb") as w:
        w.setnchannels(channels)
        w.setsampwidth(width)
        w.setframerate(rate)
        sample = struct.pack("<h", amp) if width == 2 else bytes([amp % 256])
        w.writeframes(sample * (int(seconds * rate) * channels))
    return buf.getvalue()


def test_valid_wav_is_accepted_and_measured():
    info = validate_wav(wav(1.5), max_bytes=10**7, max_seconds=120)
    assert info.seconds == pytest.approx(1.5) and info.data_bytes == 48000


@pytest.mark.parametrize(
    ("data", "code"),
    [
        (b"", "invalid_audio"),
        (b"RIFF" + b"\x00" * 60, "invalid_audio"),
        (b"not audio at all" * 10, "invalid_audio"),
        (wav(1)[:-100], "invalid_audio"),  # truncated: sizes do not fit the body
        (wav(1, rate=44100), "unsupported_audio_format"),
        (wav(1, channels=2), "unsupported_audio_format"),
        (wav(1, width=1), "unsupported_audio_format"),
        (wav(0), "invalid_audio"),  # no samples
        (wav(121), "audio_too_long"),
    ],
)
def test_bad_audio_is_refused(data, code):
    with pytest.raises(SpeechError) as e:
        validate_wav(data, max_bytes=10**8, max_seconds=120)
    assert e.value.code == code


def test_size_limit_applies_before_parsing():
    with pytest.raises(SpeechError) as e:
        validate_wav(wav(2), max_bytes=1000, max_seconds=120)
    assert e.value.code == "audio_too_large" and e.value.status == 413


def test_a_chunk_that_claims_to_be_larger_than_the_file_is_refused():
    data = bytearray(wav(1))
    struct.pack_into("<I", data, 40, 0xFFFFFFF0)  # the data chunk size
    with pytest.raises(SpeechError):
        validate_wav(bytes(data), max_bytes=10**8, max_seconds=120)


def test_transcript_cleanup_drops_non_speech_tags():
    assert clean_transcript(" [BLANK_AUDIO] ") == ""
    assert clean_transcript("hello (music) world\n[Music]") == "hello world"
    assert clean_transcript("שלום עולם") == "שלום עולם"


def _stt(tmp_path, **kw) -> WhisperCppSTT:
    binary, model = tmp_path / "whisper-cli.exe", tmp_path / "model.bin"
    binary.write_bytes(b"x")
    model.write_bytes(b"x")
    return WhisperCppSTT(binary, model, tmp_path / "stt-tmp", **kw)


def test_whisper_runs_with_an_argument_list_and_cleans_up_the_temp_file(tmp_path, monkeypatch):
    seen = {}

    def fake_run(args, **kw):
        seen["args"], seen["kw"] = args, kw
        seen["exists"] = Path(args[args.index("-f") + 1]).is_file()
        return subprocess.CompletedProcess(args, 0, "שלום עולם\n".encode(), b"")

    monkeypatch.setattr(speech.subprocess, "run", fake_run)
    stt = _stt(tmp_path)
    assert stt.transcribe(wav(1), language="he") == "שלום עולם"
    args = seen["args"]
    assert isinstance(args, list) and all(isinstance(a, str) for a in args)
    assert seen["kw"]["shell"] is False and seen["kw"]["timeout"] == 90.0
    assert args[args.index("-l") + 1] == "he" and "-m" in args and "-nt" in args
    tmp_file = Path(args[args.index("-f") + 1])
    assert tmp_file.parent == tmp_path / "stt-tmp" and tmp_file.name.startswith("stt-")
    assert len(tmp_file.stem) == len("stt-") + 32  # random 128-bit name
    assert seen["exists"] is True and not tmp_file.exists()  # deleted afterwards
    assert list((tmp_path / "stt-tmp").iterdir()) == []


@pytest.mark.parametrize(
    ("effect", "code", "status"),
    [
        (subprocess.TimeoutExpired("w", 1), "stt_timeout", 504),
        (OSError("boom"), "stt_not_installed", 503),
        (subprocess.CompletedProcess([], 3, b"", b"err"), "stt_failed", 502),
    ],
)
def test_whisper_failures_are_mapped_and_still_delete_the_file(
    tmp_path, monkeypatch, effect, code, status
):
    def fake_run(args, **kw):
        if isinstance(effect, Exception):
            raise effect
        return effect

    monkeypatch.setattr(speech.subprocess, "run", fake_run)
    stt = _stt(tmp_path)
    with pytest.raises(SpeechError) as e:
        stt.transcribe(wav(1))
    assert (e.value.code, e.value.status) == (code, status)
    assert list((tmp_path / "stt-tmp").iterdir()) == []
    assert stt.transcribe is not None and stt._busy.acquire(blocking=False)  # lock was released


def test_whisper_rejects_unknown_languages_and_missing_binaries(tmp_path):
    stt = _stt(tmp_path)
    with pytest.raises(SpeechError) as e:
        stt.transcribe(wav(1), language="--help")  # never reaches the command line
    assert e.value.code == "unsupported_language"
    missing = WhisperCppSTT(tmp_path / "nope.exe", tmp_path / "nope.bin", tmp_path / "t")
    with pytest.raises(SpeechError) as e2:
        missing.transcribe(wav(1))
    assert e2.value.code == "stt_not_installed" and missing.status()["available"] is False


def test_silent_audio_is_not_sent_to_whisper(tmp_path, monkeypatch):
    def boom(*a, **k):
        raise AssertionError("whisper-cli must not run for silence")

    monkeypatch.setattr(speech.subprocess, "run", boom)
    stt = _stt(tmp_path)
    assert stt.transcribe(wav(1, amp=0)) == "" and stt.transcribe(wav(1, amp=50)) == ""
    assert speech.is_silent(wav(1, amp=0)) and not speech.is_silent(wav(1, amp=1000))
    assert not speech.is_silent(wav(1, amp=-1000))


def test_stale_temp_files_are_swept(tmp_path):
    stt = _stt(tmp_path)
    stt.work_dir.mkdir()
    old = stt.work_dir / "stt-old.wav"
    old.write_bytes(b"x")
    os.utime(old, (1, 1))
    keep = stt.work_dir / "other.txt"
    keep.write_text("x")
    assert stt.sweep_stale() == 1 and not old.exists() and keep.exists()


class FakeSTT:
    name = "fake_stt"

    def __init__(self):
        self.calls = []

    def transcribe(self, audio, *, language=None):
        self.calls.append((len(audio), language))
        return "synthetic transcript"

    def status(self):
        return {"provider": self.name, "available": True, "model": "m"}


def _client(settings, clock, stt=None):
    app = create_app(settings, clock, stt_provider=stt)
    return TestClient(app, base_url="http://127.0.0.1:8000", headers=auth_headers(app))


def test_transcribe_endpoint_off_by_default(settings, clock):
    with _client(settings, clock) as c:
        r = c.post(f"{P}/ai/transcribe", content=wav(1), headers={"Content-Type": "audio/wav"})
        assert r.status_code == 409 and r.json()["error"]["code"] == "stt_off"
        s = c.get(f"{P}/ai/speech").json()
        assert s["stt"]["available"] is False and s["tts"]["provider"] == "client"


def test_transcribe_endpoint_validates_and_audits_without_text(settings, clock):
    fake = FakeSTT()
    with _client(settings, clock, fake) as c:
        h = {"Content-Type": "audio/wav"}
        ok = c.post(f"{P}/ai/transcribe", params={"language": "ar"}, content=wav(2), headers=h)
        assert ok.status_code == 200
        body = ok.json()
        assert body["text"] == "synthetic transcript" and body["language"] == "ar"
        assert body["audio_seconds"] == 2.0 and fake.calls == [(len(wav(2)), "ar")]
        entry = c.get(f"{P}/audit", params={"entity": "voice"}).json()["items"][0]
        assert entry["action"] == "voice.transcribe" and "synthetic" not in str(entry)
        post = c.post
        assert post(f"{P}/ai/transcribe", content=b"RIFFxxxx", headers=h).status_code == 415
        assert post(f"{P}/ai/transcribe", content=wav(1, rate=8000), headers=h).status_code == 415
        r = post(f"{P}/ai/transcribe", params={"language": "fr"}, content=wav(1), headers=h)
        assert r.status_code == 422
        r = post(f"{P}/ai/transcribe", content=wav(1), headers={"Content-Type": "text/plain"})
        assert r.status_code == 415 and r.json()["error"]["code"] == "unsupported_media_type"
        assert post(f"{P}/ai/transcribe", content=wav(125), headers=h).json()["error"]["code"] == (
            "audio_too_long"
        )
        assert post(f"{P}/ai/transcribe", content=b"", headers=h).status_code in (415, 422)


def test_audio_body_limit_is_separate_from_the_one_megabyte_json_limit(settings, clock):
    with _client(settings, clock, FakeSTT()) as c:
        h = {"Content-Type": "audio/wav"}
        assert c.post(f"{P}/ai/transcribe", content=wav(40), headers=h).status_code == 200  # 1.2 MB
        big = b"\x00" * (settings.stt_max_bytes + 10_000)
        r = c.post(f"{P}/ai/transcribe", content=big, headers=h)
        assert r.status_code == 413
        assert c.post(f"{P}/notes", content=b"x" * 1_100_000).status_code == 413  # others stay 1 MB


def test_transcribe_needs_the_token(settings, clock, raw_client):
    r = raw_client.post(f"{P}/ai/transcribe", content=wav(1), headers={"Content-Type": "audio/wav"})
    assert r.status_code == 401


@pytest.mark.skipif(
    os.environ.get("TM_TEST_WHISPER") != "1", reason="opt-in: runs the real whisper-cli"
)
def test_real_whisper_smoke_on_one_second_of_silence(tmp_path):
    from app.config import Settings

    st = Settings(data_dir=tmp_path)
    stt = WhisperCppSTT(
        st.whisper_bin_path, st.whisper_model_file, tmp_path / "stt-tmp", skip_silence=False
    )
    if not stt.status()["available"]:
        pytest.skip("whisper.cpp is not installed")
    text = stt.transcribe(wav(1.0, amp=0), language="auto")  # one second of digital silence
    print(f"WHISPER_SMOKE_MS={stt.last_run_ms:.0f} TEXT={text!r}")  # noqa: T201
    assert isinstance(text, str) and list((tmp_path / "stt-tmp").iterdir()) == []
