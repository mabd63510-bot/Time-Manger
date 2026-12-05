# ADR-0013: Voice providers (whisper.cpp for input, browser OS voices for output)

- **Status:** Accepted (pending owner review)
- **Date:** 2026-12-05
- **Deciders:** AI engineer (proposal); project owner approves

## Context
R-150 and R-151 ask for voice input and output, R-140/R-200 for everything to stay local, and
`docs/AI_MODELS.md` §3.4 lists the text-to-speech options. The browser Web Speech API must not be used
for recognition (Chromium sends audio to a cloud service). Piper's maintained fork is GPL-3.0, which is
a licensing risk if linked or bundled; Coqui XTTS and Meta MMS-TTS are non-commercial.

## Options considered
1. **Speech-to-text:** whisper.cpp (MIT) as a subprocess; faster-whisper (new Python dependency);
   Windows built-in recognition (no Hebrew/Arabic control, not portable to Android).
2. **Text-to-speech:** Piper (GPL-3.0 fork; Hebrew limited); Kokoro (no Hebrew/Arabic); OS voices
   through the backend (needs a native bridge per platform); **browser `speechSynthesis` with local
   OS voices** (no download, no licence issue, works for Hebrew and Arabic where the OS ships voices).

## Decision
- **STT:** `WhisperCppSTT` in `backend/app/ai/speech.py` runs `whisper-cli` through `subprocess.run`
  with an **argument list** (no shell). Binary and model paths come from settings
  (`TM_WHISPER_BIN`, `TM_WHISPER_MODEL_PATH`, `TM_STT_MODEL=small|large`; defaults
  `%LOCALAPPDATA%\Programs\whisper.cpp\bin\Release\whisper-cli.exe`, `ggml-small-q5_1.bin`,
  large: `ggml-large-v3-turbo-q5_0.bin`). `TM_STT_PROVIDER` defaults to `none`; the `none` provider
  answers `409 stt_off` and never fakes text.
- **Endpoint:** `POST /api/v1/ai/transcribe?language=auto|en|he|ar`, raw WAV body (16 kHz, mono,
  16-bit PCM; RIFF structure and chunk sizes validated; at most 10 MB and 120 s, own body limit).
  The audio goes to a temp file with a random 128-bit name in `<data dir>/stt-tmp`, created
  exclusively, always deleted (and swept at startup), with a timeout (90 s) and one transcription at a
  time. The language comes from a fixed allow-list, so no request value reaches the command line
  except as one of four literals. The transcript is returned only to the caller; audit records hold
  seconds, language and character count, never audio or text.
- **Silence:** clips with no audible signal are not sent to whisper (it invents words on silence;
  measured: it returned "you" for one second of digital silence).
- **TTS:** the backend `TTSProvider` is `client`: speech output is produced in the browser with the
  OS voices. The frontend may use only voices with `localService === true` (see AI_MODELS §3.4) and
  must tell the user when no local voice exists for the interface language. Piper is **not** bundled.
- Desktop (Tauri) and Android reuse the same interfaces with native bridges later (Android
  `TextToSpeech`, Windows OneCore) without changing business logic.

## Consequences
- No new Python dependency, no model download by the app; whisper.cpp and the models are installed by
  the owner (already present on the development machine).
- Whisper's first call loads the model: about 6.3 to 6.4 s for one second of audio with `small-q5_1`
  on this machine (3 runs, see AI_MODELS.md §8). Longer clips and `large` are not yet measured;
  Hebrew/Arabic word error rates are **not** measured.
- Speech output quality depends on the OS voices; Hebrew and Arabic voices may be missing on some
  Windows installs. A GPL-free neural voice remains a follow-up.
