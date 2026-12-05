"""Voice endpoints (Phase 10, ADR-0013): local speech-to-text; speech output is client side."""

import time
import uuid
from typing import Annotated, Literal

from fastapi import APIRouter, Query, Request
from starlette.concurrency import run_in_threadpool

from app.ai.speech import SpeechError, validate_wav
from app.api.deps import CtxDep
from app.api.schemas import SpeechStatusOut, TranscriptionOut
from app.errors import ValidationFailed
from app.services.base import BaseService

router = APIRouter(prefix="/ai", tags=["voice"])
WAV_TYPES = {"audio/wav", "audio/x-wav", "audio/wave", "audio/vnd.wave", "application/octet-stream"}


@router.get("/speech", response_model=SpeechStatusOut)
def speech_status(request: Request) -> SpeechStatusOut:
    asta = request.app.state.asta
    return SpeechStatusOut(
        stt=asta.stt.status(),
        tts={
            "provider": asta.tts.name,
            "detail": "Speech output uses the browser's local operating-system voices.",
        },
    )


@router.post(
    "/transcribe",
    response_model=TranscriptionOut,
    openapi_extra={
        "requestBody": {
            "required": True,
            "content": {"audio/wav": {"schema": {"type": "string", "format": "binary"}}},
        }
    },
)
async def transcribe(
    request: Request,
    ctx: CtxDep,
    language: Annotated[Literal["auto", "en", "he", "ar"], Query()] = "auto",
) -> TranscriptionOut:
    """Transcribe a 16 kHz mono 16-bit PCM WAV sent as the raw request body.

    At most ``TM_STT_MAX_BYTES`` (10 MB) and ``TM_STT_MAX_SECONDS`` (120 s). The audio is written
    to a random temp file in the data directory, deleted afterwards and never stored. The
    transcript is returned to the caller only; it is not logged or audited.
    """
    ctype = request.headers.get("content-type", "").split(";")[0].strip().lower()
    if ctype not in WAV_TYPES:
        raise SpeechError("unsupported_media_type", "Send the WAV file as the request body.", 415)
    asta = request.app.state.asta
    st = request.app.state.settings
    data = await request.body()
    if asta.stt.name == "none":
        raise SpeechError("stt_off", "Speech recognition is not configured.", 409)
    if not data:
        raise ValidationFailed("The request body is empty.")
    info = validate_wav(data, max_bytes=st.stt_max_bytes, max_seconds=st.stt_max_seconds)
    t0 = time.perf_counter()
    text = await run_in_threadpool(asta.stt.transcribe, data, language=language)
    ms = int((time.perf_counter() - t0) * 1000)
    svc = BaseService(ctx)
    svc.record(  # numbers only: neither audio nor transcript is audited
        "transcribe", "voice", str(uuid.uuid4()), None,
        {"audio_seconds": round(info.seconds, 2), "language": language, "chars": len(text)},
    )  # fmt: skip
    ctx.s.commit()
    return TranscriptionOut(
        text=text,
        language=language,
        audio_seconds=round(info.seconds, 2),
        duration_ms=ms,
        provider=asta.stt.name,
        model=asta.stt.status().get("model"),  # type: ignore[arg-type]
    )
