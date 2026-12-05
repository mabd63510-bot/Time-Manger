"""Speech providers (Phase 10, ADR-0013): whisper.cpp for speech-to-text, the browser for output.

* ``WhisperCppSTT`` runs ``whisper-cli`` as a subprocess with an *argument list* (no shell): the
  binary and model paths come from settings, the language from a fixed allow-list, and the audio
  is a temporary file with a random name inside the data directory that is always deleted.
* ``NoneSTT`` is used when speech recognition is not configured: it says so, it never fakes text.
* ``ClientTTS`` is a marker: speech output happens in the browser with the operating system's
  local voices (``speechSynthesis``), so the backend never receives text to speak and bundles no
  GPL voice engine. ``synthesize`` therefore refuses.

Audio is untrusted input: the RIFF/WAVE header is parsed and validated (16 kHz, mono, 16-bit PCM)
and size/duration limits are enforced before anything is written to disk.
"""

from __future__ import annotations

import contextlib
import logging
import os
import re
import secrets
import struct
import subprocess  # noqa: S404  (argument list only, shell is never used)
import sys
import threading
import time
from array import array
from dataclasses import dataclass
from pathlib import Path
from typing import Protocol

log = logging.getLogger("time_manger")

LANGUAGES = ("auto", "en", "he", "ar")
SAMPLE_RATE = 16_000
MAX_OUTPUT_CHARS = 20_000
_NON_SPEECH = re.compile(
    r"[\[(]\s*(?:blank_audio|silence|music|noise|applause|laughter)\s*[\])]", re.I
)


class SpeechError(Exception):
    """Stable ``code`` + safe ``message`` (never contains audio or transcript text)."""

    def __init__(self, code: str, message: str, status: int = 422) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
        self.status = status


class STTProvider(Protocol):
    name: str

    def transcribe(self, audio: bytes, *, language: str | None = None) -> str: ...

    def status(self) -> dict[str, object]: ...


class TTSProvider(Protocol):
    name: str

    def synthesize(self, text: str, *, language: str | None = None) -> bytes: ...


# --- WAV validation --------------------------------------------------------------------------
@dataclass(frozen=True)
class WavInfo:
    seconds: float
    data_bytes: int
    data_offset: int  # where the PCM samples start (not always 44: LIST/fact chunks shift it)


def validate_wav(data: bytes, *, max_bytes: int, max_seconds: float) -> WavInfo:
    """Accept only 16 kHz, mono, 16-bit PCM RIFF/WAVE whose chunk sizes fit inside the body."""
    if len(data) > max_bytes:
        raise SpeechError("audio_too_large", f"Audio is larger than {max_bytes} bytes.", 413)
    if len(data) < 44 or data[0:4] != b"RIFF" or data[8:12] != b"WAVE":
        raise SpeechError("invalid_audio", "Audio must be a RIFF/WAVE file.", 415)
    riff_size = struct.unpack_from("<I", data, 4)[0]
    if riff_size + 8 > len(data):
        raise SpeechError("invalid_audio", "The WAV file is truncated.", 415)
    pos, fmt, data_len, data_off = 12, None, None, 0
    while pos + 8 <= len(data):
        cid = data[pos : pos + 4]
        size = struct.unpack_from("<I", data, pos + 4)[0]
        body = pos + 8
        if body + size > len(data):
            raise SpeechError("invalid_audio", "A WAV chunk is larger than the file.", 415)
        if cid == b"fmt ":
            if size < 16:
                raise SpeechError("invalid_audio", "The WAV format chunk is too short.", 415)
            fmt = struct.unpack_from("<HHIIHH", data, body)
        elif cid == b"data":
            data_len, data_off = size, body
            break
        pos = body + size + (size & 1)  # chunks are word aligned
    if fmt is None or data_len is None:
        raise SpeechError("invalid_audio", "The WAV file has no format or data chunk.", 415)
    tag, channels, rate, _byte_rate, _align, bits = fmt
    if tag != 1 or channels != 1 or rate != SAMPLE_RATE or bits != 16:
        raise SpeechError(
            "unsupported_audio_format", "Audio must be 16 kHz, mono, 16-bit PCM WAV.", 415
        )
    if data_len == 0:
        raise SpeechError("invalid_audio", "The WAV file contains no audio.", 415)
    seconds = data_len / (SAMPLE_RATE * 2)
    if seconds > max_seconds:
        raise SpeechError("audio_too_long", f"Audio is longer than {max_seconds:g} seconds.", 422)
    return WavInfo(seconds=seconds, data_bytes=data_len, data_offset=data_off)


SILENCE_PEAK = 200  # of 32768: below this the clip is silence (whisper invents text there)


def is_silent(data: bytes, info: WavInfo | None = None) -> bool:
    """True if a 16-bit PCM WAV contains no audible signal (peak below a threshold).

    The samples are read at the offset the chunk parser found (``info``); without ``info`` the
    file is parsed here first, so a non-canonical header can never point at the wrong bytes."""
    if info is None:
        info = validate_wav(data, max_bytes=len(data), max_seconds=float("inf"))
    pcm = array("h")
    body = data[info.data_offset : info.data_offset + info.data_bytes]
    pcm.frombytes(body[: len(body) - len(body) % 2])
    if sys.byteorder == "big":
        pcm.byteswap()
    return not pcm or max(max(pcm), -min(pcm)) < SILENCE_PEAK


def clean_transcript(raw: str) -> str:
    """Drop whisper's non-speech tags ([BLANK_AUDIO], (music) ...) and cap the length."""
    text = _NON_SPEECH.sub(" ", raw)
    return re.sub(r"\s+", " ", text).strip()[:MAX_OUTPUT_CHARS]


# --- providers -------------------------------------------------------------------------------
class NoneSTT:
    name = "none"

    def __init__(self, reason: str | None = None) -> None:
        self.reason = reason  # a fixed message, for example why whisper.cpp was refused

    def transcribe(self, audio: bytes, *, language: str | None = None) -> str:
        raise SpeechError("stt_off", "Speech recognition is not configured.", 409)

    def status(self) -> dict[str, object]:
        detail = self.reason or "Speech recognition is off."
        return {"provider": "none", "available": False, "detail": detail}


class ClientTTS:
    """Speech output is produced in the browser (OS voices); the backend only reports that."""

    name = "client"

    def synthesize(self, text: str, *, language: str | None = None) -> bytes:
        raise SpeechError("tts_is_client_side", "Speech output is done in the browser.", 409)


class SpeechConfigError(ValueError):
    """The configured whisper.cpp paths are not safe to run (finding 7)."""


def _inside(path: Path, folder: Path) -> bool:
    try:
        path.relative_to(folder)
    except ValueError:
        return False
    return True


def validate_whisper_paths(
    binary: Path, model: Path, *, protected_dir: Path, windows: bool | None = None
) -> tuple[Path, Path]:
    """Both paths absolute, the binary a real ``.exe`` on Windows (a ``.bat``/``.cmd`` would be
    run through cmd.exe), the model a ``.bin`` file, and neither inside ``protected_dir`` (the
    data directory, where user files and temp audio live). Returns the resolved paths."""
    windows = (os.name == "nt") if windows is None else windows
    for label, p in (("binary", binary), ("model", model)):
        if not Path(p).is_absolute():
            raise SpeechConfigError(f"The whisper {label} path must be absolute.")
    b, m, guard = Path(binary).resolve(), Path(model).resolve(), Path(protected_dir).resolve()
    if windows and b.suffix.lower() != ".exe":
        raise SpeechConfigError("The whisper binary must be an .exe file.")
    if m.suffix.lower() != ".bin":
        raise SpeechConfigError("The whisper model must be a .bin file.")
    if _inside(b, guard) or _inside(m, guard):
        raise SpeechConfigError("The whisper binary and model must be outside the data folder.")
    return b, m


class WhisperCppSTT:
    name = "whisper_cpp"

    def __init__(
        self,
        binary: Path,
        model: Path,
        work_dir: Path,
        *,
        timeout_s: float = 90.0,
        max_bytes: int = 10 * 1024 * 1024,
        max_seconds: float = 120.0,
        threads: int = 4,
        skip_silence: bool = True,
        data_dir: Path | None = None,
    ) -> None:
        self.skip_silence = skip_silence
        binary, model = validate_whisper_paths(binary, model, protected_dir=data_dir or work_dir)
        self.binary, self.model, self.work_dir = binary, model, work_dir
        self.timeout_s, self.max_bytes, self.max_seconds = timeout_s, max_bytes, max_seconds
        self.threads = threads
        self._busy = threading.Semaphore(1)  # one transcription at a time (CPU/GPU, RAM)
        self.last_run_ms: float | None = None

    def status(self) -> dict[str, object]:
        ok_bin, ok_model = self.binary.is_file(), self.model.is_file()
        detail = "ready" if ok_bin and ok_model else "whisper-cli or the model file is missing"
        return {
            "provider": self.name,
            "available": ok_bin and ok_model,
            "detail": detail,
            "model": self.model.name,
            "languages": list(LANGUAGES),
            "max_bytes": self.max_bytes,
            "max_seconds": self.max_seconds,
        }

    def sweep_stale(self, max_age_s: float = 3600.0) -> int:
        """Delete leftover temp files (for example after a crash); returns how many."""
        removed = 0
        if not self.work_dir.is_dir():
            return 0
        for p in self.work_dir.glob("stt-*.wav"):
            with contextlib.suppress(OSError):
                if time.time() - p.stat().st_mtime > max_age_s:
                    p.unlink()
                    removed += 1
        return removed

    def transcribe(self, audio: bytes, *, language: str | None = None) -> str:
        lang = (language or "auto").lower()
        if lang not in LANGUAGES:  # also keeps the value out of the argument list unless safe
            raise SpeechError("unsupported_language", "Language must be auto, en, he or ar.", 422)
        info = validate_wav(audio, max_bytes=self.max_bytes, max_seconds=self.max_seconds)
        if self.skip_silence and is_silent(audio, info):
            return ""  # whisper hallucinates words on silence; there is nothing to transcribe
        if not (self.binary.is_file() and self.model.is_file()):
            raise SpeechError("stt_not_installed", "whisper.cpp or its model was not found.", 503)
        if not self._busy.acquire(blocking=False):
            raise SpeechError("stt_busy", "Another transcription is running.", 429)
        path = self.work_dir / f"stt-{secrets.token_hex(16)}.wav"
        try:
            self.work_dir.mkdir(parents=True, exist_ok=True)
            fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
            with os.fdopen(fd, "wb") as fh:
                fh.write(audio)
            return self._run(path, lang)
        finally:
            with contextlib.suppress(OSError):
                path.unlink(missing_ok=True)
            self._busy.release()

    def _run(self, wav: Path, lang: str) -> str:
        args = [
            str(self.binary),
            "-m", str(self.model),
            "-f", str(wav),
            "-l", lang,
            "-t", str(self.threads),
            "-nt",  # no timestamps
            "-np",  # print only the result
        ]  # fmt: skip
        flags = getattr(subprocess, "CREATE_NO_WINDOW", 0)
        t0 = time.perf_counter()
        try:
            proc = subprocess.run(  # noqa: S603  (fixed binary from settings, no shell)
                args,
                capture_output=True,
                stdin=subprocess.DEVNULL,
                timeout=self.timeout_s,
                check=False,
                shell=False,
                creationflags=flags,
            )
        except subprocess.TimeoutExpired:
            raise SpeechError(
                "stt_timeout", "Transcription took too long and was stopped.", 504
            ) from None
        except OSError:
            raise SpeechError(
                "stt_not_installed", "whisper.cpp could not be started.", 503
            ) from None
        self.last_run_ms = (time.perf_counter() - t0) * 1000
        if proc.returncode != 0:
            log.warning("whisper-cli exited with code %s", proc.returncode)  # never log output
            raise SpeechError("stt_failed", "Transcription failed.", 502)
        return clean_transcript(proc.stdout.decode("utf-8", errors="replace"))
