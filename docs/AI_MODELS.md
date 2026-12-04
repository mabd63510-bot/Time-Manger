# Time Manger — Local AI Models and Benchmark Plan

Status: Draft v0.1. **No benchmarks have been run yet.** All model information below is a
candidate list from general knowledge (as of late 2026). Versions, sizes and licenses must be
re-checked on the official model cards before any download (R-190).

## 1. Strategy

- Local AI wherever technically possible (R-140); no paid cloud LLM API required (R-147).
- Provider interface so models and runtimes can change without rebuilding (R-141; ADR-0004).
- Use **different models for different jobs**: chat and tool use, extraction (structured JSON),
  vision (screenshots, scans), embeddings, STT, TTS.
- Pick by measured results on our own evaluation set, not by size (R-144).
- Hardware tiers chosen during onboarding through hardware detection (R-221).

## 2. Hardware tiers (proposed)

| Tier | Typical hardware | Model class | Expected use |
|---|---|---|---|
| **Lite** | 8 GB RAM, no or integrated GPU | ~4B, Q4 quantized | Chat, simple extraction; slower vision |
| **Standard** | 16 GB RAM and/or 6–8 GB VRAM | 7–9B Q4 (or 4B at higher quality) | Default experience |
| **Pro** | 32 GB+ RAM and/or 12–24 GB VRAM | 14B–32B dense or MoE (for example 30B-A3B) | Best quality for long documents |
| **No AI** | Any | None | Full app without ASTA features |

### This development machine (detected 2026-12-03)

| Item | Value |
|---|---|
| CPU | AMD Ryzen 7 5800H, 8 cores / 16 threads |
| RAM | 15.3 GB |
| GPU | NVIDIA GeForce RTX 3060 Laptop, **6 GB VRAM** (plus AMD Radeon integrated) |
| Disk free | C: 114 GB, D: 489 GB |
| OS | Windows 11 Home |
| Ollama | 0.40.19 installed |
| Local models present | `qwen3-vl:4b-instruct` (3.3 GB) |

→ **Standard tier, lower end.** 4B models fit fully in VRAM; 8B Q4 (~5 GB) fits tightly and
leaves little room for context; 14B+ would partly run on the CPU and be much slower (to be measured).

## 3. Candidate models (verify before use)

### 3.1 Chat, tool calling, extraction

| Family / size | License (verify) | Notes |
|---|---|---|
| Qwen3 4B / 8B / 14B, Qwen3-30B-A3B (MoE) | Apache-2.0 | Strong tool calling and JSON, multilingual incl. Hebrew and Arabic; primary candidate |
| Qwen3-VL 4B / 8B | Apache-2.0 | Vision + text; 4B already on this machine |
| Gemma 3 4B / 12B, Gemma 3n (mobile) | Gemma Terms of Use (custom) | Good multilingual and vision; review custom terms for commercial use |
| Llama 3.x 8B | Llama Community License (custom) | Acceptable-use and attribution terms; weaker Hebrew |
| Mistral Small 3.x (24B) | Apache-2.0 | Pro tier only |
| Phi-4-mini (3.8B) | MIT | Lite tier candidate; check Hebrew/Arabic quality |
| IBM Granite (small) | Apache-2.0 | Tool-calling focused; check language coverage |
| Hebrew-specialized (for example DictaLM) and Arabic-specialized (for example Jais/ALLaM) | Varies | Benchmark for language quality; licensing must allow commercial use |

Newer releases since this list was written must be added during the benchmark spike.

### 3.2 Embeddings (multilingual retrieval)

| Model | License (verify) | Notes |
|---|---|---|
| BGE-M3 | MIT | Strong multilingual, 568M params |
| multilingual-e5 (small/base/large) | MIT | Lightweight options |
| Qwen3-Embedding 0.6B / 4B | Apache-2.0 | Multilingual; available on Ollama |
| nomic-embed-text | Apache-2.0 | Mostly English, used as a baseline only |

### 3.3 Speech-to-text (R-150)

- **whisper.cpp** (MIT) with Whisper models (MIT): `base`/`small` for Lite, `large-v3-turbo` for
  Standard/Pro. Hebrew accuracy must be measured; Hebrew fine-tunes (for example ivrit.ai) are
  candidates if licensing allows.
- Alternatives to compare: faster-whisper (MIT, CTranslate2), Windows built-in speech (no extra download).

### 3.4 Text-to-speech (R-151) — hardest area for Hebrew and Arabic

| Option | License (verify) | Hebrew / Arabic | Note |
|---|---|---|---|
| Piper | Original repo MIT (archived); maintained fork is **GPL-3.0** | Arabic voices yes; Hebrew limited | GPL fork is a commercial-licensing risk if linked |
| Kokoro | Apache-2.0 | No Hebrew/Arabic at last check | English quality is high |
| OS voices (Windows SAPI/OneCore, Android TextToSpeech) | Bundled with OS | Usually yes | Zero download; quality varies |
| Coqui XTTS | CPML (non-commercial) | — | **Rejected** for commercial use |
| Meta MMS-TTS | CC-BY-NC | Yes | **Rejected** (non-commercial) |

Proposal: start with OS-provided voices behind the `TTSProvider` interface and evaluate local
neural TTS per language.

**Local-only constraint (R-140, R-150, R-151, R-200):** the browser Web Speech API must not be used
for speech recognition, and browser `speechSynthesis` voices may only be used when they are
reported as local (`SpeechSynthesisVoice.localService === true`). In Chromium-based browsers the
recognition service and some "natural"/online voices send audio or text to a cloud service. Speech
goes through the backend `STTProvider`/`TTSProvider` (whisper.cpp, OS voices via the backend or a
desktop/Android native bridge) so that audio and text stay on the device.

### 3.5 Android runtimes (R-146)

LiteRT-LM (Apache-2.0, Google), MediaPipe LLM Inference, llama.cpp Android builds and ONNX Runtime
Mobile. Evaluate with Gemma 3n / Qwen3 small models. Deferred until the Android phase.

## 4. Benchmark plan (R-143)

**Harness:** `evals/` directory, Python script calling the provider interface, results saved as
JSON and summarized in a table in this document. Synthetic test data only, never real user data.

| Metric | How it is measured |
|---|---|
| Hardware requirements | Peak RAM/VRAM (nvidia-smi, process memory), model file size |
| Inference speed | Time to first token, tokens/second, total latency (p50/p95) for fixed prompts |
| Tool-calling reliability | % correct tool + valid args on ~100 scripted requests (EN/HE/AR), incl. the R-106 examples |
| Structured JSON | % schema-valid outputs with Ollama `format` (JSON schema) and without |
| EN/HE/AR understanding | Extraction F1 for tasks and dates; human rating of answers (1–5) |
| Document analysis | Assignment extraction from synthetic syllabi (PDF/DOCX) vs. gold labels; hallucinated-deadline rate (must be ~0, R-134) |
| Image understanding | Screenshots and scans of timetables → events, accuracy vs. gold |
| Commercial licensing | Pass/fail review of the model license |
| Memory usage | Steady-state and peak memory at 4k and 16k context |

**Decision rule (proposed):** pick the smallest model per tier that reaches ≥95% schema-valid
JSON, ≥90% correct tool calls and a 0% invented-deadline rate on the test set, with acceptable latency.

## 5. Runtime metrics in the product (R-148)

Every AI call stores provider, model, operation, input/output tokens (from Ollama's
`prompt_eval_count` / `eval_count`), time to first token, total time, success or error code.
Shown on the Settings → AI diagnostics page. Kept local.

## 6. Ollama configuration rules

- Bind only to `127.0.0.1` (the default). Never set `OLLAMA_HOST=0.0.0.0` (R-213).
- The app checks Ollama health and installed models; onboarding offers guided downloads with the
  size shown before download (R-221).
- Respect `OLLAMA_MODELS` location so models can live on a large drive (for example D:).

## 7. Recommendations for this machine (2026-12-03, UNBENCHMARKED)

From `docs/research/2026-12-tooling-review.md` §3 (sizes from the Ollama library pages; VRAM
figures are arithmetic from model configs, not measurements). **No model has been downloaded.**

| Role | Standard (this machine) | Lite tier | License |
|---|---|---|---|
| Chat + tools + JSON (+ vision) | `qwen3.5:4b-q4_K_M` (3.3 GB) | `qwen3.5:2b-q4_K_M` (1.9 GB) | Apache-2.0 |
| Text extraction (comparison) | `qwen3:4b-instruct-2507-q4_K_M` (2.5 GB) | — | Apache-2.0 |
| Vision | `qwen3-vl:4b-instruct` (**already installed**, 3.3 GB) | `qwen3-vl:2b-instruct` (1.9 GB) | Apache-2.0 |
| Embeddings (EN/HE/AR) | `bge-m3` (1.2 GB) | `qwen3-embedding:0.6b` (639 MB) | MIT / Apache-2.0 |
| Speech-to-text | whisper.cpp 1.9.6 CUDA build + `large-v3-turbo-q5_0` (574 MB); Hebrew variant from ivrit.ai to compare | CPU build + `small-q5_1` (190 MB) | MIT (ivrit.ai models Apache-2.0; dataset terms unread) |

- **8–9B models** (`qwen3:8b`, `qwen3.5:9b`, `qwen3-vl:8b`, `gemma4:e4b`) exceed 6 GB VRAM with
  KV cache; possible optional "quality" mode with CPU offload.
- **Custom licenses** (Gemma 3, EmbeddingGemma, Llama 3.1) are not defaults. Gemma 4's license is unverified.
- **Memory budget:** a 4B chat model, bge-m3 and whisper turbo cannot all stay in 6 GB together;
  load in turn with `keep_alive`, or run whisper on the CPU. Always set `num_ctx`.
- Hebrew and Arabic quality is **not stated** on the qwen3.5 and bge-m3 cards and must be benchmarked.
- Recommended first downloads (need approval, ~5.1 GB total): `qwen3.5:4b-q4_K_M`, `bge-m3`,
  `qwen3:4b-instruct-2507-q4_K_M`. Move model storage to D: first (set the user variable
  `OLLAMA_MODELS=D:\OllamaModels`, restart Ollama, re-pull rather than copying blobs).

### Ollama security notes
- Keep the default 127.0.0.1 bind; never set `OLLAMA_HOST=0.0.0.0`; keep `OLLAMA_ORIGINS` unset.
- The backend is the only Ollama client and uses an endpoint allow-list (chat, embed, tags, show).
- Fix status of CVE-2026-5757, CVE-2026-7020 and CVE-2026-103663 for 0.40.19 is **unverified**;
  check before Phase 7.

## 8. Results

_No benchmark results yet._ The benchmark spike is scheduled in `docs/ROADMAP.md` (Phase 7a).
