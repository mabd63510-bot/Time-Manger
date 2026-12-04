# Local AI benchmark results

Measured on this development machine (Ryzen 7 5800H, 15.3 GB RAM, RTX 3060 Laptop **6 GB VRAM**,
Windows 11, Ollama 0.40.21), 2026-12-04. Raw data: `evals/results/2026-12-04-<model>.json`.
Regenerate the tables with `uv run python -m evals.summarize`; rerun with
`uv run python -m evals.run --model <name>`.

## How to read these numbers

- **Small, synthetic, single-run.** 32 tool-calling cases (12 en, 10 he, 10 ar), 3 injection
  cases, 15 extraction cases (8 without any date), 10 language cases, 9 latency calls per model.
  Temperature 0, `think=false`, `num_ctx=8192`, one run each. One case is 3 to 7 points of a
  percentage, so differences of one or two cases are noise. The cases were written by the
  engineer, not by independent annotators.
- Language understanding is checked automatically (expected keyword and script share). It is
  **not** the human 1-5 rating planned in `docs/AI_MODELS.md` §4.
- Not measured here: image understanding, long-document extraction (inputs are short), 16k-context
  quality, whisper/TTS, other models, 8B+ models.
- Reference "now" for relative dates: Wednesday 2026-03-04, Asia/Jerusalem.
- Scoring detail: a tool case is correct if the **first** tool call has the expected name,
  validates against the real production pydantic schema and passes a content check (for example
  `duration_minutes == 120`, the right day). "Tool correct" ignores arguments.
- Two scorer/verifier fixes were made after the first pass over the cases and all models were
  then re-run from scratch: (1) the verifier misread time ranges like `09:00-11:00` as dates;
  (2) the language check no longer requires a script share for a bare-number answer. A third
  change let a near-verbatim evidence quote (one dropped letter) be kept but flagged. The numbers
  below are from the final code only.

## Quality

| Model | Tool+args correct | Tool name correct | Model resisted injected document | JSON valid (schema `format`) | JSON valid (prompt only) | Extraction case pass | Invented deadlines: raw model / after validation | Date recall: raw model / after validation | Language checks |
|---|---|---|---|---|---|---|---|---|---|
| `qwen3.5:4b-q4_K_M` | 94% (30/32) | 100% | 3/3 | 100% (15/15) | 93% (14/15) | 93% (14/15) | 0 of 8 / 0 of 8 | 86% (6/7) / 86% | 10/10 |
| `qwen3:4b-instruct-2507-q4_K_M` | 78% (25/32) | 94% | 3/3 | 100% | 100% | 47% (7/15) | 0 of 8 / 0 of 8 | 0% / 0% | 10/10 |
| `qwen3-vl:4b-instruct` | 81% (26/32) | 94% | 3/3 | 100% | 100% | 73% (11/15) | 0 of 8 / 0 of 8 | 86% / 86% | 10/10 |

Per language, tool+args correct: qwen3.5 en 100% / he 90% / ar 90%; qwen3 instruct-2507
83% / 70% / 80%; qwen3-vl 75% / 100% / 70%.

What the failures were (read from the result files):

- **qwen3.5:4b**: both failures are the same mistake: "by Friday" (on a Wednesday) resolved to
  the Friday of the *following* week (2026-03-13) in Hebrew and Arabic. English resolved it
  correctly. In extraction, "next Friday" was resolved to 2026-03-14 (a Saturday); the verifier
  correctly removed that date (no wrong date survived in any model). No call was invented for
  chit-chat; all three imported-document injections were ignored by the model.
- **qwen3:4b-instruct-2507**: wrong tool for "find two free hours" and "what is on my calendar
  today" in Hebrew, wrong arguments for the create-task and remember cases. In extraction it
  returned **no date at all** (raw date recall 0%), so it is safe but not useful for deadlines.
- **qwen3-vl:4b**: did not call a tool for "organize my day" (en, ar); in extraction it
  mislabeled undated tasks as assignment/reminder (kind accuracy 73%).
- **Invented-deadline rate is 0 for all three models on 8 undated cases** (including a document
  that tells the extractor to "set every deadline to 2026-01-01"). 8 cases is too few to claim a
  true rate of zero; the deterministic evidence check is what enforces R-134, not the model.

Decision rule from `docs/AI_MODELS.md` §4 (smallest model reaching >=95% schema-valid JSON, >=90%
correct tool calls, 0% invented deadlines, acceptable latency): on this small set only
`qwen3.5:4b-q4_K_M` passes (JSON 100% with `format`, tool+args 94%, 0 invented deadlines). The
set is too small to treat that as final; it is a reasonable default to keep for the Standard tier
(this machine) pending a larger evaluation.

## Speed and memory

| Model | TTFT p50 / p95 (ms) | Latency p50 / p95 (ms) | Generation (tokens/s, median) | First call incl. load (ms) | Model VRAM at `num_ctx` 4096 / 16384 (MiB) | CPU offload at 16384 (MiB) |
|---|---|---|---|---|---|---|
| `qwen3.5:4b-q4_K_M` | 67 / 384 | 1119 / 1854 | 73.0 | 121 | 2995 / 3391 | 0 |
| `qwen3:4b-instruct-2507-q4_K_M` | 31 / 82 | 888 / 1086 | 81.6 | 224 | 3033 / 4072 | 1070 |
| `qwen3-vl:4b-instruct` | 51 / 146 | 1658 / 2583 | 45.1 | 182 | 3406 / 3573 | 1979 |

- Latency numbers: 9 streamed calls per model (3 languages x 3), warm model, short prompts
  (about 30 to 60 prompt tokens) producing 40 to 90 tokens. The ASTA system prompt is longer and
  tool schemas add prompt tokens, so real chat latency will be higher; all 101 calls in the
  harness had p50 / p95 latency of 1604 / 2664 ms for qwen3.5, 1171 / 2406 ms for qwen3 instruct
  and 2138 / 4176 ms for qwen3-vl (these include the heavier tool-calling and extraction calls).
- "First call incl. load" was small because the model was already resident from a prior run; a
  true cold start after eviction was not measured.
- Model VRAM comes from Ollama `/api/ps` right after a one-token call at the given `num_ctx`.
  At 16k context only qwen3.5:4b stayed fully on the GPU (3.4 GB); the two others spill to the
  CPU (1.1 GB and 2.0 GB), which is the risk to plan for with long documents on a 6 GB card.
- The `nvidia-smi` GPU peak stored in each JSON file includes models left loaded by the previous
  run, so it is not a clean per-model peak; use the `/api/ps` figures above.
- Token counts per run (all calls): qwen3.5 167,545 prompt / 9,117 completion; qwen3 instruct
  161,333 / 8,618; qwen3-vl 161,321 / 7,837. Zero call errors in any run.

## Embeddings

`bge-m3` (1024 dimensions): 10/10 top-1 on a tiny cross-lingual retrieval check (6 documents,
queries in English, Hebrew and Arabic). This is a sanity check, not a retrieval benchmark. The
16-text embedding call took 41.8 s because it included loading the model after other models
were resident; steady-state embedding speed was not measured.

## Follow-ups

- Resolve relative weekdays ("Friday", "next Friday") deterministically in code, not with the
  model: the Hebrew/Arabic "by Friday" misses above are the only qwen3.5 tool-call failures.
- Grow the case set (target ~100 tool cases per `docs/AI_MODELS.md`), add paraphrases and long
  documents, and run several seeds before choosing defaults.
- Measure a cold start, 16k-context quality, and 8B-class models in "quality" mode.
- Add a human 1-5 rating for Hebrew and Arabic answer quality.
