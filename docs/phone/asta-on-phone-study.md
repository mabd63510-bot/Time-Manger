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

## 5. What needs the owner's approval (not done)

CLAUDE.md rule 10: no new dependencies or model downloads without approval.

1. Add `com.google.ai.edge.litertlm:litertlm-android` (Apache-2.0) to `apps/mobile/android/app/build.gradle`.
2. Download Gemma 4 E2B `.litertlm` (~2.6 GB) from Hugging Face; accept the Gemma terms (owner must do this).
3. Optional: add `com.google.mlkit:genai-prompt` for Gemini Nano.
4. A real Flip 8 (or any phone with 8 GB+ RAM) to measure speed, heat and battery; the emulator cannot.

With approval, the plan is: plugin `LocalLlmPlugin.kt` (load/unload/generate with streaming), an in-app
"Download ASTA model (2.6 GB, Wi-Fi only)" button in Settings → AI, then point ASTA's chat at it.

## 6. Prototype (built now, no new dependencies)

- `apps/mobile/android/app/src/main/kotlin/app/timemanger/android/AiProbePlugin.kt` — `AiProbe.getCapabilities()` returns
  Android version, chip, RAM, free storage, whether AICore is installed, and the recommended `onDeviceModel`
  (`gemma-4-e2b` / `gemma-3-1b` / `none`) and `systemModel` (`gemini-nano` / `none`). Pure rules in `AiTierRules`.
- Unit tests: `AiTierRulesTest` (5 tests: a Flip 8-class phone gets `gemma-4-e2b`, 6 GB phones get the 1 B model,
  low storage, old/32-bit/low-RAM phones get `none`, Gemini Nano needs AICore).
- Run on the test phone (emulator, Android 17, 4 GB): `onDeviceModel: none`, `systemModel: none`, which is right for it.
  On a Flip 8 the rules give `gemma-4-e2b` and `gemini-nano`.
- Not built: actual on-device generation (blocked by §5).
