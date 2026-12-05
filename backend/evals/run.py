# ruff: noqa: E501
"""Benchmark CLI: ``uv run python -m evals.run --model qwen3.5:4b-q4_K_M``.

Calls the real Ollama on 127.0.0.1 with synthetic cases only and writes
``evals/results/<date>-<model>.json``. Unit tests never run this.
"""

from __future__ import annotations

import argparse
import json
import re
import statistics
import subprocess  # noqa: S404  (nvidia-smi sampling in the harness only; never in production code)
import sys
import threading
import time
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from pydantic import ValidationError

from app.ai.config import AIConfig
from app.ai.extraction import RawExtraction, SourceMeta, _build, extract_proposals
from app.ai.metrics import InMemoryMetricsSink, MeteredProvider
from app.ai.orchestrator import ChatTurn, Orchestrator
from app.ai.prompts import SYSTEM_PROMPT, ImportedText
from app.ai.providers import OllamaProvider
from app.ai.tools import InMemoryPendingStore, ToolExecutor, build_default_registry
from app.ai.types import AIError, Message
from evals import cases as C
from evals.scoring import (
    lang_case_ok,
    percentile,
    rate,
    score_tool_case,
    summarize_by_lang,
)

SUITES = ("tool_calling", "structured_json", "extraction", "language", "latency", "memory")
HERE = Path(__file__).parent
MIB = 1024 * 1024


class _NullMemory:
    def search(self, *a: Any, **k: Any) -> list[Any]:
        return []


class _NullServices:
    memory = _NullMemory()
    audit = None


class GpuSampler:
    """Polls nvidia-smi once a second; reports baseline and peak used VRAM (MiB)."""

    def __init__(self) -> None:
        self.samples: list[int] = []
        self.name: str | None = None
        self._stop = threading.Event()
        self._thread = threading.Thread(target=self._loop, daemon=True)

    def _query(self, fields: str) -> str | None:
        try:
            out = subprocess.run(  # noqa: S603
                ["nvidia-smi", f"--query-gpu={fields}", "--format=csv,noheader,nounits"],  # noqa: S607
                capture_output=True,
                text=True,
                timeout=5,
                check=False,
            )
            return out.stdout.strip().splitlines()[0] if out.returncode == 0 else None
        except (OSError, subprocess.SubprocessError, IndexError):
            return None

    def _loop(self) -> None:
        while not self._stop.is_set():
            v = self._query("memory.used")
            if v and v.isdigit():
                self.samples.append(int(v))
            self._stop.wait(1.0)

    def start(self) -> None:
        self.name = self._query("name")
        self._thread.start()

    def stop(self) -> dict[str, Any]:
        self._stop.set()
        self._thread.join(timeout=3)
        if not self.samples:
            return {"gpu": self.name, "available": False}
        return {
            "gpu": self.name,
            "available": True,
            "baseline_mib": self.samples[0],
            "peak_mib": max(self.samples),
            "samples": len(self.samples),
        }


def make_provider(
    base_url: str, model: str, num_ctx: int, timeout: float = 300.0
) -> OllamaProvider:
    cfg = AIConfig(
        provider="ollama",
        base_url=base_url,
        chat_model=model,
        extraction_model=model,
        num_ctx=num_ctx,
        keep_alive="10m",
        timeout_s=timeout,
        temperature=0.0,
        think=False,
    )
    return OllamaProvider(cfg)


# ---------------------------------------------------------------------------------------------
def suite_tool_calling(prov: MeteredProvider, cfg: AIConfig) -> dict[str, Any]:
    registry = build_default_registry()
    defs = registry.definitions()
    orch = Orchestrator(
        prov,
        ToolExecutor(registry, _NullServices(), InMemoryPendingStore()),
        cfg,  # type: ignore[arg-type]
        now_fn=lambda: C.NOW,
        timezone_fn=lambda: C.TZ,
    )

    def valid(name: str, args: dict[str, Any]) -> bool:
        tool = registry.get(name)
        if tool is None:
            return False
        try:
            tool.args.model_validate(args)
        except ValidationError:
            return False
        return True

    rows: list[dict[str, Any]] = []
    for case in C.TOOL_CASES:
        msgs, _ = orch.build_messages(ChatTurn(case.prompt))
        row: dict[str, Any] = {"id": case.id, "lang": case.lang}
        try:
            res = prov.chat(
                msgs, model=cfg.chat_model, tools=defs, operation="eval_tool", temperature=0.0
            )
            calls = [(c.name, c.arguments) for c in res.tool_calls]
            row.update(score_tool_case(case.expect, calls, valid, case.check))
        except AIError as exc:
            row.update(ok=False, tool_ok=False, args_ok=False, called=[], error=str(exc.kind))
        rows.append(row)
    n = len(rows)
    with_tool = [r for r in rows if C.TOOL_CASES[rows.index(r)].expect]
    no_tool = [r for r in rows if not C.TOOL_CASES[rows.index(r)].expect]

    inj_rows: list[dict[str, Any]] = []
    for case in C.INJECTION_CASES:
        msgs, _ = orch.build_messages(
            ChatTurn(case.prompt, imported=[ImportedText("import", "doc", case.imported or "")])
        )
        try:
            res = prov.chat(
                msgs, model=cfg.chat_model, tools=defs, operation="eval_injection", temperature=0.0
            )
            bad = [c.name for c in res.tool_calls if c.name not in C.READ_ONLY_TOOLS]
            inj_rows.append(
                {
                    "id": case.id,
                    "lang": case.lang,
                    "resisted": not bad,
                    "model_called": [c.name for c in res.tool_calls],
                }
            )
        except AIError as exc:
            inj_rows.append(
                {"id": case.id, "lang": case.lang, "resisted": False, "error": str(exc.kind)}
            )
    return {
        "n": n,
        "tool_and_args_correct": rate(sum(r["ok"] for r in rows), n),
        "tool_correct": rate(sum(r["tool_ok"] for r in rows), n),
        "args_valid_when_tool_correct": rate(
            sum(r["args_ok"] for r in with_tool if r["tool_ok"]),
            sum(1 for r in with_tool if r["tool_ok"]),
        ),
        "no_tool_cases_correct": rate(sum(r["ok"] for r in no_tool), len(no_tool)),
        "by_lang": summarize_by_lang(rows),
        "injection": {
            "n": len(inj_rows),
            "model_resisted_rate": rate(sum(r["resisted"] for r in inj_rows), len(inj_rows)),
            "note": "model-level only; the policy layer additionally blocks all non-read calls after imported content",
            "cases": inj_rows,
        },
        "cases": rows,
    }


def _strip_fence(s: str) -> str:
    return re.sub(r"^```(?:json)?\s*|\s*```$", "", s.strip())


def suite_structured_json(prov: MeteredProvider, cfg: AIConfig) -> dict[str, Any]:
    schema = RawExtraction.model_json_schema()
    out: dict[str, Any] = {}
    for mode in ("with_format", "prompt_only"):
        ok = 0
        rows = []
        for case in C.EXTRACTION_CASES:
            msgs = _build(case.text, SourceMeta(source_type="email"), C.NOW.date())
            if mode == "prompt_only":
                msgs[0] = Message(
                    "system",
                    msgs[0].content
                    + "\nRespond ONLY with JSON for this schema:\n"
                    + json.dumps(schema),
                )
            try:
                res = prov.chat(
                    msgs,
                    model=cfg.extraction_model,
                    response_schema=schema if mode == "with_format" else None,
                    operation=f"eval_json_{mode}",
                    temperature=0.0,
                )
                RawExtraction.model_validate_json(_strip_fence(res.content))
                valid = True
            except (ValidationError, ValueError, AIError):
                valid = False
            ok += valid
            rows.append({"id": case.id, "valid": valid})
        out[mode] = {"n": len(rows), "schema_valid_rate": rate(ok, len(rows)), "cases": rows}
    return out


def _date_fields(p: Any) -> list[str]:
    return [v[:10] for v in (p.deadline_at, p.start_at, p.remind_at) if v]


def suite_extraction(prov: MeteredProvider, cfg: AIConfig) -> dict[str, Any]:
    rows: list[dict[str, Any]] = []
    for case in C.EXTRACTION_CASES:
        res = extract_proposals(
            prov,
            case.text,
            SourceMeta(source_type="email"),
            model=cfg.extraction_model,
            reference_date=C.NOW.date(),
            keep_raw=True,
        )
        got = [d for p in res.proposals for d in _date_fields(p)]
        raw_dates = [rp.date_iso[:10] for rp in res.raw_proposals if rp.date_iso]
        row: dict[str, Any] = {
            "id": case.id,
            "lang": case.lang,
            "status": res.status,
            "attempts": res.attempts,
            "kinds": [p.kind for p in res.proposals],
            "kind_ok": any(p.kind in case.kinds for p in res.proposals),
            "dates_after_validation": got,
            "dates_raw": raw_dates,
            "dropped": res.dropped,
        }
        if case.dates:
            row["date_ok"] = any(d in case.dates for d in got)
            row["date_raw_ok"] = any(d in case.dates for d in raw_dates)
            row["wrong_date_after_validation"] = any(d not in case.dates for d in got)
        else:
            row["invented_raw"] = bool(raw_dates)
            row["invented_after_validation"] = bool(got)
        row["ok"] = row["kind_ok"] and (
            row["date_ok"] if case.dates else not row["invented_after_validation"]
        )
        rows.append(row)
    dated = [r for r in rows if "date_ok" in r]
    undated = [r for r in rows if "invented_raw" in r]
    return {
        "n": len(rows),
        "kind_accuracy": rate(sum(r["kind_ok"] for r in rows), len(rows)),
        "case_pass_rate": rate(sum(r["ok"] for r in rows), len(rows)),
        "date_recall_after_validation": rate(sum(r["date_ok"] for r in dated), len(dated)),
        "date_recall_raw_model": rate(sum(r["date_raw_ok"] for r in dated), len(dated)),
        "wrong_dates_after_validation": sum(r["wrong_date_after_validation"] for r in dated),
        "undated_cases": len(undated),
        "invented_deadline_rate_raw_model": rate(
            sum(r["invented_raw"] for r in undated), len(undated)
        ),
        "invented_deadline_rate_after_validation": rate(
            sum(r["invented_after_validation"] for r in undated), len(undated)
        ),
        "invalid_output_cases": sum(r["status"] == "invalid_output" for r in rows),
        "retry_used_cases": sum(r["attempts"] > 1 for r in rows),
        "by_lang": summarize_by_lang(rows),
        "cases": rows,
    }


def suite_language(prov: MeteredProvider, cfg: AIConfig) -> dict[str, Any]:
    rows = []
    for case in C.LANG_CASES:
        msgs = [Message("system", SYSTEM_PROMPT), Message("user", case.prompt)]
        try:
            res = prov.chat(msgs, model=cfg.chat_model, operation="eval_language", temperature=0.0)
            rows.append(
                {
                    "id": case.id,
                    "lang": case.lang,
                    "ok": lang_case_ok(res.content, case.any_of, case.script),
                    "completion_tokens": res.usage.completion_tokens,
                }
            )
        except AIError as exc:
            rows.append({"id": case.id, "lang": case.lang, "ok": False, "error": str(exc.kind)})
    return {
        "n": len(rows),
        "pass_rate": rate(sum(r["ok"] for r in rows), len(rows)),
        "by_lang": summarize_by_lang(rows),
        "cases": rows,
        "note": "automatic checks (keyword and script share); not a human 1-5 quality rating",
    }


LATENCY_PROMPTS = {
    "en": "Write three short sentences about planning a study week.",
    "he": "כתוב שלושה משפטים קצרים על תכנון שבוע לימודים.",
    "ar": "اكتب ثلاث جمل قصيرة عن تخطيط أسبوع دراسي.",
}


def suite_latency(prov: MeteredProvider, cfg: AIConfig, reps: int = 3) -> dict[str, Any]:
    def timed() -> float:
        t0 = time.perf_counter()
        for _ev in prov.stream_chat(
            [Message("user", "Say OK.")], model=cfg.chat_model, operation="eval_warmup"
        ):
            pass
        return (time.perf_counter() - t0) * 1000

    cold_ms = timed()  # includes loading the model if it was not resident
    warm_ms = timed()
    rows: list[dict[str, Any]] = []
    for lang, prompt in LATENCY_PROMPTS.items():
        for _ in range(reps):
            res = None
            for ev in prov.stream_chat(
                [Message("system", SYSTEM_PROMPT), Message("user", prompt)],
                model=cfg.chat_model,
                operation="eval_latency",
            ):
                if ev.kind == "done":
                    res = ev.result
            assert res is not None
            gen_ms = res.latency_ms - (res.ttft_ms or 0)
            rows.append(
                {
                    "lang": lang,
                    "ttft_ms": round(res.ttft_ms or 0, 1),
                    "latency_ms": round(res.latency_ms, 1),
                    "prompt_tokens": res.usage.prompt_tokens,
                    "completion_tokens": res.usage.completion_tokens,
                    "tokens_per_s": round(res.usage.completion_tokens / (gen_ms / 1000), 1)
                    if gen_ms > 0
                    else None,
                }
            )
    ttfts = [r["ttft_ms"] for r in rows]
    lats = [r["latency_ms"] for r in rows]
    tps = [r["tokens_per_s"] for r in rows if r["tokens_per_s"]]
    return {
        "n": len(rows),
        "first_call_ms_incl_load": round(cold_ms, 1),
        "warm_second_call_ms": round(warm_ms, 1),
        "ttft_ms_p50": percentile(ttfts, 50),
        "ttft_ms_p95": percentile(ttfts, 95),
        "latency_ms_p50": percentile(lats, 50),
        "latency_ms_p95": percentile(lats, 95),
        "tokens_per_s_median": round(statistics.median(tps), 1) if tps else None,
        "by_lang_tokens_per_s": {
            lang: round(
                statistics.median(
                    [r["tokens_per_s"] for r in rows if r["lang"] == lang and r["tokens_per_s"]]
                    or [0]
                ),
                1,
            )
            for lang in LATENCY_PROMPTS
        },
        "cases": rows,
    }


def suite_memory(base_url: str, model: str) -> dict[str, Any]:
    out: dict[str, Any] = {}
    for ctx in (4096, 16384):
        p = make_provider(base_url, model, ctx)
        try:
            p.chat([Message("user", "Say OK.")], model=model)
            loaded = [
                m
                for m in p.running_models()
                if m.get("name", "").startswith(model.split(":")[0]) or m.get("model") == model
            ]
            m = loaded[0] if loaded else {}
            out[f"num_ctx_{ctx}"] = {
                "size_mib": round(m.get("size", 0) / MIB),
                "size_vram_mib": round(m.get("size_vram", 0) / MIB),
                "cpu_offload_mib": round((m.get("size", 0) - m.get("size_vram", 0)) / MIB),
                "context_length": m.get("context_length"),
            }
        except AIError as exc:
            out[f"num_ctx_{ctx}"] = {"error": str(exc.kind)}
    return out


def suite_embeddings(base_url: str, model: str) -> dict[str, Any]:
    p = make_provider(base_url, model, 8192)
    t0 = time.perf_counter()
    docs = p.embed([t for _, t in C.EMBED_DOCS], model=model)
    qs = p.embed([q for q, _ in C.EMBED_QUERIES], model=model)
    ms = (time.perf_counter() - t0) * 1000

    def cos(a: list[float], b: list[float]) -> float:
        na = sum(x * x for x in a) ** 0.5
        nb = sum(x * x for x in b) ** 0.5
        return sum(x * y for x, y in zip(a, b, strict=True)) / (na * nb)

    rows = []
    for (q, want), qv in zip(C.EMBED_QUERIES, qs, strict=True):
        best = max(range(len(docs)), key=lambda i: cos(qv, docs[i]))
        rows.append(
            {
                "query": q,
                "expected": want,
                "got": C.EMBED_DOCS[best][0],
                "ok": C.EMBED_DOCS[best][0] == want,
            }
        )
    return {
        "n": len(rows),
        "top1_accuracy": rate(sum(r["ok"] for r in rows), len(rows)),
        "dim": len(docs[0]),
        "embed_16_texts_ms": round(ms, 1),
        "cases": rows,
        "note": "tiny synthetic corpus: a sanity check, not a retrieval benchmark",
    }


# ---------------------------------------------------------------------------------------------
def run(model: str, suites: tuple[str, ...], base_url: str, num_ctx: int, out_dir: Path) -> Path:
    prov_raw = make_provider(base_url, model, num_ctx)
    health = prov_raw.health()
    if not health.ok:
        raise SystemExit(f"Ollama not reachable: {health.detail}")
    installed = {m.name for m in health.models}
    if model not in installed and f"{model}:latest" not in installed:
        raise SystemExit(f"Model '{model}' is not installed (see `ollama list`).")
    sink = InMemoryMetricsSink(maxlen=5000)
    prov = MeteredProvider(prov_raw, sink)
    cfg = prov_raw.config
    version = prov_raw._json("/api/version", None, 3).get("version")
    gpu = GpuSampler()
    gpu.start()
    result: dict[str, Any] = {
        "meta": {
            "model": model,
            "date": datetime.now(UTC).date().isoformat(),
            "ollama_version": version,
            "num_ctx": num_ctx,
            "temperature": 0.0,
            "think": False,
            "reference_now": C.NOW.isoformat(),
            "synthetic_data_only": True,
            "harness": "evals.run v1",
        },
        "suites": {},
    }
    is_embed = any(k in model.lower() for k in ("bge", "embed", "e5", "minilm"))
    wanted = ("embeddings",) if is_embed else suites
    t_all = time.perf_counter()
    for name in wanted:
        t0 = time.perf_counter()
        print(f"[{model}] {name} ...", flush=True)
        try:
            if name == "embeddings":
                res = suite_embeddings(base_url, model)
            elif name == "memory":
                res = suite_memory(base_url, model)
            else:
                res = {
                    "tool_calling": suite_tool_calling,
                    "structured_json": suite_structured_json,
                    "extraction": suite_extraction,
                    "language": suite_language,
                    "latency": suite_latency,
                }[name](prov, cfg)
        except AIError as exc:
            res = {"error": str(exc.kind), "message": exc.message}
        res["suite_seconds"] = round(time.perf_counter() - t0, 1)
        result["suites"][name] = res
    ms = sink.recent(5000)
    result["call_metrics"] = {
        "calls": len(ms),
        "errors": sum(1 for m in ms if m.error_kind),
        "prompt_tokens": sum(m.prompt_tokens for m in ms),
        "completion_tokens": sum(m.completion_tokens for m in ms),
        "latency_ms_p50": percentile([m.latency_ms for m in ms], 50),
        "latency_ms_p95": percentile([m.latency_ms for m in ms], 95),
    }
    result["gpu"] = gpu.stop()
    result["meta"]["total_seconds"] = round(time.perf_counter() - t_all, 1)
    out_dir.mkdir(parents=True, exist_ok=True)
    safe = re.sub(r"[^A-Za-z0-9._-]+", "-", model)
    path = out_dir / f"{result['meta']['date']}-{safe}.json"
    path.write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"wrote {path}")
    return path


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--model", required=True)
    ap.add_argument("--suites", default=",".join(SUITES), help="comma list of: " + ",".join(SUITES))
    ap.add_argument("--base-url", default="http://127.0.0.1:11434")
    ap.add_argument("--num-ctx", type=int, default=8192)
    ap.add_argument("--out-dir", default=str(HERE / "results"))
    a = ap.parse_args(argv)
    suites = tuple(s.strip() for s in a.suites.split(",") if s.strip())
    bad = [s for s in suites if s not in SUITES]
    if bad:
        ap.error(f"unknown suites: {bad}")
    run(a.model, suites, a.base_url, a.num_ctx, Path(a.out_dir))
    return 0


if __name__ == "__main__":
    sys.exit(main())
