# ASTA on the phone, for free — study and decision

Date: 2026-12-12. Phone session (Galaxy Z Flip 8 target). Status: **decision made, prototype partly built** (see §6).

## 1. The target phone (published specs)

| | Galaxy Z Flip 8 | Source |
|---|---|---|
| Launch | Announced 22 Jul 2026, on sale 7 Aug 2026 | Wikipedia |
| Android | Android 17, One UI 9 (up to 7 upgrades) | Wikipedia |
| Chip | Snapdragon 8 Elite Gen 5 for Galaxy (US, Canada, China); Exynos 2600 (rest of world, so most likely Israel) | Wikipedia, Android Authority, GSMArena |
| GPU | Adreno 840 / Xclipse 960 | Wikipedia |
| RAM | 12 GB | all sources |
| Storage | 256 or 512 GB, UFS 4.0 | Wikipedia |
| Battery | 4,300 mAh | Wikipedia |
| Cover screen | 4.1" AMOLED, 948 × 1048 px, up to 120 Hz | Wikipedia, devicespecifications |

Sources: [Wikipedia](https://en.wikipedia.org/wiki/Samsung_Galaxy_Z_Flip_8),
[Android Authority](https://www.androidauthority.com/samsung-galaxy-z-flip-8-3687727/),
[GSMArena review](https://www.gsmarena.com/samsung_galaxy_z_flip8-review-2989.php),
[Tom's Guide review](https://www.tomsguide.com/phones/samsung-phones/samsung-galaxy-z-flip-8-review),
[devicespecifications](https://www.devicespecifications.com/en/model/1a3967d7).

What this means: 12 GB RAM and a 2026 flagship GPU are enough for a 2–4 B parameter model on the phone.
Today ASTA uses `qwen3.5:4b-q4_K_M` in Ollama on the laptop (RTX 3060). Ollama does not run on Android.

## 2. Options compared

All options below cost nothing to use. Speeds are vendor-published, not measured by us (no real Flip 8 here;
the emulator has 4 GB RAM and no AICore, so it cannot run any of them).

| Option | Quality for ASTA (tools, dates, he/ar) | Speed (decode) | Size on phone | Battery | Privacy | Works offline | Fits Flip 8 |
|---|---|---|---|---|---|---|---|
| **A. Gemma 4 E2B on LiteRT-LM** (Google, Apache-2.0 runtime) | Good. Gemma is trained on 140+ languages incl. Hebrew and Arabic; supports function calling. Weaker than the laptop's 4B Qwen | ~47 tok/s CPU, ~52 tok/s GPU, first token 0.3 s GPU (S26 Ultra) | 2.6 GB file | Medium: only while ASTA answers; GPU is efficient | Everything on the phone | Yes | Yes: 12 GB RAM, Adreno/Xclipse GPU, Android 17 |
| A2. Gemma 4 E4B on LiteRT-LM | Better | ~18–22 tok/s (S26 Ultra) | 3.7 GB | Higher | On phone | Yes | Yes, but slower and heavier |
| B. Gemini Nano 4 via ML Kit Prompt API (Android AICore) | Good for short text; Hebrew/Arabic not documented | Fast (system NPU) | 0 for us (system model, shared) | Low; Android enforces a per-app battery quota | On phone | Yes | **Listed by Google for Galaxy Z Flip8** |
| C. llama.cpp + Qwen3 4B Q4 (GGUF) | Same model family as the laptop, best tool calling | ~15–30 tok/s reported on older Snapdragons; no Flip 8 number | 2.5 GB | High (CPU) | On phone | Yes | Yes, but needs our own native build (NDK) and tuning |
| D. ExecuTorch + Llama/Qwen | Good | Comparable to C | 1–3 GB | Medium | On phone | Yes | Yes; heavier integration, fewer ready models |
| E. MediaPipe LLM Inference | — | — | — | — | — | — | Android version is in maintenance mode; Google points to LiteRT-LM (A) |
| F. The user's own computer as the server (today's Ollama) | Best (4B Qwen on a GPU) | Fast | 0 | Lowest on the phone | Data crosses the home Wi-Fi; needs pairing + TLS; backend is loopback-only today on purpose | No (only at home, laptop on) | Yes |
| G. Free cloud tiers (Gemini API free tier etc.) | Very good | Fast | 0 | Low | **Breaks the local-first rule**: personal data leaves the device; free tiers may use data for training; quotas change | No | Yes |

Speeds and sizes: [LiteRT-LM overview](https://developers.google.com/edge/litert-lm/overview) and
[GitHub README](https://github.com/google-ai-edge/LiteRT-LM) (Samsung S24/S25/S26 Ultra measurements);
devices: [ML Kit GenAI overview](https://developers.google.com/ml-kit/genai);
[ML Kit Prompt API alpha](https://android-developers.googleblog.com/2025/10/ml-kit-genai-prompt-api-alpha-release.html);
[MediaPipe LLM Inference status](https://developers.google.com/edge/mediapipe/solutions/genai/llm_inference/android);
llama.cpp phone speeds: [DEV Community report](https://dev.to/engineeredai/run-a-local-llm-on-android-what-ram-tier-you-need-and-which-models-actually-work-2nkp),
[llama.cpp Hexagon discussion](https://github.com/ggml-org/llama.cpp/discussions/14356).

Facts from the ML Kit page worth knowing:
- Gemini Nano 4 device list names "Galaxy Z Flip7, Galaxy Z Flip8, Galaxy Z Fold7, Galaxy Z Fold8" and the S25/S26 series.
- The GenAI APIs are "intended for interactive, user-facing requests while your app is in the foreground"; background calls can be blocked, and there is a per-app battery quota.
- No language list for the Prompt API. ML Kit's advanced speech recognition lists Arabic (beta) but not Hebrew.
- None of it runs on the emulator: it needs AICore on a real phone (and not on an unlocked bootloader, for speech).

## 3. Decision

**Primary: A — Gemma 4 E2B on LiteRT-LM, on the phone, GPU backend.**
**Fallback chain:** Gemini Nano (B) when the model is not downloaded yet → the user's own computer (F) at home, opt-in → AI off (the app works fully without AI).

Why:
1. **Hebrew and Arabic.** The owner uses three languages; Gemma documents broad multilingual support, Gemini Nano does not list languages. ASTA is useless if it cannot read a Hebrew syllabus.
2. **Local-first and free.** Runs with no account, no network, no quota. Option G breaks the project's privacy rule; F only works at home.
3. **It fits the Flip 8 comfortably.** 2.6 GB of 256 GB storage; ~3 GB RAM while answering out of 12 GB; ~50 tok/s means a 60-word answer in about 2 s.
4. **Same model on every device later.** Gemma 4 E2B also runs in Ollama on the laptop, so ASTA's prompts and tool definitions can be tested once.
5. **Battery.** The model loads only while ASTA is open and is released after 2 minutes idle; nothing runs in the background (also what AICore enforces for Nano).
6. **Gemini Nano is the zero-download fast path, not the primary**: no documented Hebrew/Arabic, foreground-only, quota, and Google can change the model under us.

Risks: Gemma 4 E2B is weaker than the laptop's 4B Qwen at dates and tool use. Mitigation already in the backend
design: the model only *interprets*; dates, availability and conflicts are checked deterministically (CLAUDE.md rule 7),
and important actions need confirmation (ADR-0014). Weights are under Google's Gemma terms (not Apache) — check in
`docs/DEPENDENCIES.md` before shipping.

Not chosen: C/D need our own native builds and give no clear gain over LiteRT-LM on this phone; E is deprecated;
G is ruled out by the local-first rule (could be an opt-in "bring your own key" later, decision D-9).

## 4. How it plugs into the phone app

```
ASTA panel (web) ──► AI provider choice (run time)
                      ├─ AiProbe.getCapabilities()  (built, see §6)
                      ├─ "gemma-4-e2b" downloaded  ─► LiteRT-LM Kotlin plugin (to build, needs approval)
                      ├─ AICore present            ─► ML Kit Prompt API plugin (to build, needs approval)
                      ├─ home computer paired      ─► existing /api/v1/asta over TLS (needs a backend change)
                      └─ none                      ─► "AI is off" card (exists today)
```

The backend's ASTA tool layer stays the single place where actions are validated. On the phone, the model runs in
Kotlin and only returns text/tool calls; the Python core (or, until it runs on Android, the paired computer)
validates and executes them.

## 5. Owner approval (given 2026-12-12)

The owner approved LiteRT-LM and the Gemma 4 E2B model ("Yes, approve", 2026-12-12). Recorded in `docs/DEPENDENCIES.md` §4f.

1. Added `com.google.ai.edge.litertlm:litertlm-android` 0.20.1 (Apache-2.0). It is compiled with Kotlin 2.4, so the build now
   uses the Kotlin Gradle plugin 2.4.21 instead of AGP 9.4's built-in 2.2.10.
2. Model: `litert-community/gemma-4-E2B-it-litert-lm`, file `gemma-4-E2B-it.litertlm` (2.59 GB). **Correction to the
   first version of this study:** Gemma 4 is Apache-2.0 and this repository is not gated, so there are no terms to accept.
3. Not added: ML Kit GenAI for Gemini Nano (optional fallback; not needed for the prototype).
4. Still needed: a real Flip 8 (or any phone with 8 GB+ RAM) to measure speed, heat and battery.

## 6. Prototype (working on the test phone)

**What it does.** Settings → AI and memory → **"AI on this phone (test)"** (only inside the Android app):
1. Shows the phone check (`AiProbe`: memory, free storage, whether the model fits).
2. **Download the model (2.6 GB)**: Android's DownloadManager fetches the file once, Wi-Fi only, with a progress bar and a
   notification; the URL is pinned to one Hugging Face commit; the app checks size and SHA-256 before using it, deletes a
   damaged file, and refuses to start when less than 2.6 GB + 1 GB is free.
3. **Start the model**: loads Gemma 4 E2B with LiteRT-LM (GPU first on phones, CPU on the emulator; CPU is the fallback).
4. **Ask ASTA**: a question box with a sample planning question; the answer streams in word by word; the card shows the time
   to first words, total time and tokens per second. ASTA answers in the app language (English, Hebrew, Arabic) as plain text.

ASTA's real chat panel still uses the computer's AI; this card proves the model runs on the phone. Nothing leaves the phone
except the one-time model download.

**Code.**
- `apps/mobile/android/app/src/main/kotlin/app/timemanger/android/LocalAiPlugin.kt`: Capacitor plugin `LocalAi`
  (`status`, `load`, `generate` with streamed `partial` events, `cancel`, `unload`, `download`, `downloadStatus`,
  `cancelDownload`). Pure rules in `LocalAiRules` (model check, backend order, answer length, prompt cut, writing speed,
  download states, pinned URL).
- `AiProbePlugin.kt` (device check, from the first prototype).
- Web: `apps/web/src/lib/localAi.ts` (typed wrapper, ASTA instructions), `apps/web/src/components/PhoneAiCard.tsx`,
  placed first in Settings → AI and memory; strings in en/he/ar (`phoneAi.*`).

**Tests.** Kotlin `LocalAiRulesTest` (9) and `AiTierRulesTest` (5); web `PhoneAiCard.test.tsx` (5: hidden on web, missing
model, download progress, start + streamed answer + speed, ASTA language). All Kotlin tests 44/44, web unit tests 130/130.

**Measured on the test phone** (`Flip_Demo` emulator: Android 17, x86_64, 6 GB, CPU only; it runs on the laptop's processor,
so these numbers say "it works", not "this is how fast a Flip 8 is"):

| Run | Start the model | First words | Whole answer | Speed |
|---|---|---|---|---|
| English, first start | 11.8 s | 2.6 s | 10.6 s | (not measured yet) |
| Hebrew (model already in memory cache) | 2.4 s | 3.8 s | 10.1 s | 17.5 tokens/s |
| Arabic | (already started) | 1.5 s | 9.6 s | 19.4 tokens/s |
| English, from the in-app download | 7.2 s | 2.8 s | 9.6 s | 14.9 tokens/s |

In-app download on the emulator: about 6½ minutes for 2.6 GB including the SHA-256 check. Answers were sensible plans in all
three languages (screenshots: `docs/phone/asta-prototype/`). Published figures for a Snapdragon 8 Elite phone are about
47 tokens/s (CPU) and 52 tokens/s (GPU), so a Flip 8 should be roughly 3× faster than the emulator.

**Next steps (not done).**
1. Point ASTA's chat panel at the on-device model when it is loaded (fallback: computer's AI, then "AI is off").
2. Give the phone model ASTA's tools (add task, add event) through LiteRT-LM tool calling, with the same confirm step as on desktop.
3. Measure heat and battery on a real Flip 8; unload the model when the app goes to the background.
