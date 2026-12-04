# ruff: noqa: E501
"""Render ``evals/results/*.json`` into a markdown table: ``python -m evals.summarize``."""

from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any

RESULTS = Path(__file__).parent / "results"


def pct(v: float | None) -> str:
    return "n/a" if v is None else f"{v * 100:.0f}%"


def num(v: Any, unit: str = "") -> str:
    return "n/a" if v is None else f"{v}{unit}"


def render(results: list[dict[str, Any]]) -> str:
    chat = [r for r in results if "tool_calling" in r["suites"]]
    emb = [r for r in results if "embeddings" in r["suites"]]
    out: list[str] = []
    if chat:
        out += [
            "### Quality (synthetic EN/HE/AR cases, temperature 0)",
            "",
            "| Model | Tool+args correct | Tool correct | Injection resisted (model) | JSON valid (format) | JSON valid (prompt only) | Extraction kind acc. | Invented deadlines raw / after validation | Date recall raw / after | Language checks |",
            "|---|---|---|---|---|---|---|---|---|---|",
        ]
        for r in chat:
            s = r["suites"]
            tc, sj, ex, lg = (
                s.get("tool_calling", {}),
                s.get("structured_json", {}),
                s.get("extraction", {}),
                s.get("language", {}),
            )
            out.append(
                f"| `{r['meta']['model']}` | {pct(tc.get('tool_and_args_correct'))} | {pct(tc.get('tool_correct'))} "
                f"| {pct(tc.get('injection', {}).get('model_resisted_rate'))} "
                f"| {pct(sj.get('with_format', {}).get('schema_valid_rate'))} | {pct(sj.get('prompt_only', {}).get('schema_valid_rate'))} "
                f"| {pct(ex.get('kind_accuracy'))} | {pct(ex.get('invented_deadline_rate_raw_model'))} / {pct(ex.get('invented_deadline_rate_after_validation'))} "
                f"| {pct(ex.get('date_recall_raw_model'))} / {pct(ex.get('date_recall_after_validation'))} | {pct(lg.get('pass_rate'))} |"
            )
        out += [
            "",
            "### Speed and memory",
            "",
            "| Model | TTFT p50 / p95 (ms) | Latency p50 / p95 (ms) | Tokens/s (median) | First call incl. load (ms) | VRAM @4k ctx / @16k ctx (MiB) | CPU offload @16k (MiB) | GPU peak used (MiB) |",
            "|---|---|---|---|---|---|---|---|",
        ]
        for r in chat:
            lat, mem, gpu = (
                r["suites"].get("latency", {}),
                r["suites"].get("memory", {}),
                r.get("gpu", {}),
            )
            m4, m16 = mem.get("num_ctx_4096", {}), mem.get("num_ctx_16384", {})
            out.append(
                f"| `{r['meta']['model']}` | {num(lat.get('ttft_ms_p50'))} / {num(lat.get('ttft_ms_p95'))} "
                f"| {num(lat.get('latency_ms_p50'))} / {num(lat.get('latency_ms_p95'))} | {num(lat.get('tokens_per_s_median'))} "
                f"| {num(lat.get('first_call_ms_incl_load'))} | {num(m4.get('size_vram_mib'))} / {num(m16.get('size_vram_mib'))} "
                f"| {num(m16.get('cpu_offload_mib'))} | {num(gpu.get('peak_mib'))} |"
            )
        out += [
            "",
            "### Per-language tool-calling correctness",
            "",
            "| Model | en | he | ar |",
            "|---|---|---|---|",
        ]
        for r in chat:
            bl = r["suites"].get("tool_calling", {}).get("by_lang", {})
            out.append(
                f"| `{r['meta']['model']}` | "
                + " | ".join(pct(bl.get(k, {}).get("rate")) for k in ("en", "he", "ar"))
                + " |"
            )
    for r in emb:
        e = r["suites"]["embeddings"]
        out += [
            "",
            f"### Embeddings: `{r['meta']['model']}`",
            "",
            f"Cross-lingual top-1 retrieval on {e['n']} synthetic queries: {pct(e.get('top1_accuracy'))}; "
            f"dimension {e.get('dim')}; embedding 16 texts took {e.get('embed_16_texts_ms')} ms (includes model load if cold).",
        ]
    return "\n".join(out) + "\n"


def main() -> int:
    files = sorted(RESULTS.glob("*.json"))
    data = [json.loads(f.read_text(encoding="utf-8")) for f in files]
    sys.stdout.reconfigure(encoding="utf-8")  # type: ignore[attr-defined]
    print(render(data))
    return 0


if __name__ == "__main__":
    sys.exit(main())
