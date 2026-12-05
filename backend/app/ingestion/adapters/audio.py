"""Audio recording (WAV) import: transcribed locally with the configured speech engine
(whisper.cpp through ``app.ai.speech``), then handled like pasted text.

The service transcribes (the engine is a configured provider, not a parser), so ``parse`` receives
the transcript. The audio itself is never stored. The transcript is untrusted data.
"""

from app.ingestion.base import ImportedItem, ImportMeta, IngestError, clean_label, clean_text


class AudioWavAdapter:
    kind = "audio_wav"
    display_name = "Audio recording (WAV)"
    capabilities = frozenset({"text", "binary"})
    extensions = (".wav",)

    def parse(self, data: bytes | str, meta: ImportMeta) -> list[ImportedItem]:
        if not isinstance(data, str):
            raise IngestError("parse_failed", "Audio must be transcribed before import.")
        text, truncated = clean_text(data, meta.limits.max_chars)
        if not text.strip():
            raise IngestError("empty_input", "No speech was found in the recording.")
        title = clean_label(meta.label, 200) or "Audio recording"
        return [
            ImportedItem(kind="text", title=title, text=text, mime="audio/wav", truncated=truncated)
        ]
