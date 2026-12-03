# ADR-0004: Interchangeable local AI provider layer, Ollama first

- **Status:** Accepted (owner brief)
- **Date:** 2026-12-03
- **Deciders:** Project owner, ASTA Studio

## Context
R-140, R-141, R-145, R-147: local AI, replaceable models, Ollama as the first desktop runtime, no paid cloud API; the app must work without AI (R-024).

## Decision
Define `AIProvider`, `EmbeddingProvider`, `STTProvider` and `TTSProvider` interfaces with capability flags. Implement Ollama first and a `none` provider. Record metrics for every call (R-148). The model for each job is configurable.

## Consequences
Models can be swapped by configuration. Provider-specific features (for example JSON-schema output) must be capability-checked. Benchmarks decide default models (AI_MODELS §4).
