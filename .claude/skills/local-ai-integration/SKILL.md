---
name: local-ai-integration
description: Workflow for changes to Time Manger's local AI — adding or switching a model or runtime (Ollama, whisper.cpp, TTS, LiteRT-LM), changing the provider interface, adding or changing a production ASTA tool, prompts, extraction, memory/retrieval, AI metrics, or running model benchmarks. Use whenever work touches models, prompts or ASTA behavior.
argument-hint: "[AI change, e.g. 'add qwen3:8b as Standard-tier chat model' or 'add move_tasks tool']"
---

# Local AI integration

Request: $ARGUMENTS

Reference: `docs/AI_MODELS.md`, `docs/ARCHITECTURE.md` §7–§10, `docs/SECURITY.md` §5,
ADR-0004, ADR-0007, ADR-0010. Usually delegate the implementation to `ai-engineer`.

## A. Adding or switching a model / runtime
1. Check the model card: exact version, parameter count, quantization, **license** (commercial use?),
   languages (EN/HE/AR), tool-calling and JSON support, vision support.
2. Check the hardware tier it targets (Lite / Standard / Pro) and expected memory.
3. **Ask the owner before downloading**: state model name, download size and disk location.
   Never run `ollama pull` without that approval.
4. Configure it through the provider settings — never hardcode a model name in business logic.
5. Run the benchmark harness (`evals/`) on synthetic data; record real numbers in `docs/AI_MODELS.md` §7.
6. Update `docs/DEPENDENCIES.md` if a new runtime or library is involved.

## B. Adding or changing a production ASTA tool
1. Define the tool: name, purpose, Pydantic argument schema, **risk tier** (read / propose / change /
   destructive-external), confirmation behavior, audit entry.
2. The handler calls the services layer only. **Forbidden:** shell, arbitrary file-system access,
   arbitrary network fetch, source-code access, Claude Code tools, generic "execute" tools.
3. Arguments derived from imported content → always require confirmation.
4. Tests: valid/invalid arguments, tier enforcement, confirmation flow, prompt-injection cases (EN/HE/AR).
5. `security-reviewer` must review every new or changed tool.

## C. Prompts, extraction and memory
- Keep instructions separate from untrusted content (delimited data blocks with source labels).
- Extraction must output evidence spans; missing dates stay empty ("not stated").
- Retrieval: top-k with a token budget; never send the full history.
- Record metrics (tokens, time to first token, latency, errors) for every call.

## D. Always
- The app must still work with the `none` provider (R-024).
- Ollama stays on 127.0.0.1. No paid cloud LLM dependency.
- Report real measurements only; mark anything unmeasured as "not measured".
