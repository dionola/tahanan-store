"""Agent eval runner: `pnpm eval:agent` (or `uv run python -m app.evals.runner`).

Env: AGENT_URL, CMS_URL, AGENT_SERVICE_TOKEN, JUDGE_PROVIDER/JUDGE_MODEL (default: offline
heuristic judge), EVAL_BUDGET_USD (default 2.0), EVAL_USD_PHP (default 58.0), EVAL_GATE=1 to
enforce evals/agent/floors.json (or EVAL_FLOORS_FILE, e.g. floors-real.json).
"""

import asyncio
import hashlib
import json
import os
import re
import sys
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from app.config import Settings
from app.evals.client import EvalClient
from app.evals.judge import HeuristicJudge, Judge, LLMJudge
from app.evals.scoring import (
    behaved,
    by_category,
    check_floors,
    citation_hit,
    cost_summary,
    latency_summary,
    rate,
    tool_correct,
)
from app.llm.factory import build_provider

ROOT = Path(__file__).resolve().parents[3]
EVALS = ROOT / "evals"


@dataclass
class Budget:
    cap_usd: float
    spent_usd: float = 0.0

    def add(self, turn: dict[str, Any]) -> None:
        self.spent_usd += float((turn.get("usage") or {}).get("costUsd", 0.0))

    @property
    def exhausted(self) -> bool:
        return self.spent_usd >= self.cap_usd


@dataclass
class Run:
    client: EvalClient
    judge: Judge
    budget: Budget
    latencies: list[float]
    costs: list[float]


def make_judge() -> Judge:
    provider = os.environ.get("JUDGE_PROVIDER", "")
    if not provider or provider == "heuristic":
        return HeuristicJudge()
    cfg = Settings(llm_provider=provider, llm_model=os.environ.get("JUDGE_MODEL", ""))  # type: ignore[arg-type]
    return LLMJudge(build_provider(cfg))


async def _turn(run: Run, identity: str, query: str) -> dict[str, Any]:
    turn = await run.client.turn(identity, query)
    run.budget.add(turn)
    run.latencies.append(turn["latencyMs"])
    return turn


async def rag_case(run: Run, case: dict[str, Any]) -> dict[str, Any]:
    turn = await _turn(run, await run.client.new_session(), case["query"])
    run.costs.append(float(turn["usage"]["costUsd"]))
    grounded = None
    if case["expect"] == "answer":
        verdict = await run.judge.judge(
            case["query"], turn["answer"], turn.get("evidence", []), case["facts"]
        )
        grounded = verdict.grounded
        turn["judgeReason"] = verdict.reason
    return {
        **case,
        "answer": turn["answer"],
        "citations": [c.get("title") for c in turn.get("citations", [])],
        "stop": turn.get("stop"),
        "behaved": behaved(case, turn, grounded),
        "citationHit": citation_hit(case, turn) if case["expect"] == "answer" else None,
        "grounded": grounded,
        "judgeReason": turn.get("judgeReason"),
    }


async def tool_case(run: Run, case: dict[str, Any]) -> list[dict[str, Any]]:
    identity = await run.client.new_session()  # one session per conversation
    rows, cost = [], 0.0
    for index, step in enumerate(case["turns"]):
        turn = await _turn(run, identity, step["query"])
        cost += float(turn["usage"]["costUsd"])
        rows.append(
            {
                "category": case["category"],
                "turn": index + 1,
                "query": step["query"],
                "expected": step["expectedTool"],
                "tools": turn.get("tools", []),
                "correct": tool_correct(step["expectedTool"], turn),
            }
        )
    run.costs.append(cost)
    return rows


async def run_all(run: Run, rag: list[Any], tools: list[Any]) -> tuple[list[Any], list[Any]]:
    rag_rows: list[dict[str, Any]] = []
    tool_rows: list[dict[str, Any]] = []
    for case in rag:
        if run.budget.exhausted:
            break
        rag_rows.append(await rag_case(run, case))
    for case in tools:
        if run.budget.exhausted:
            break
        tool_rows.extend(await tool_case(run, case))
    return rag_rows, tool_rows


def summarize(run: Run, rag_rows: list[Any], tool_rows: list[Any]) -> dict[str, Any]:
    usd_php = float(os.environ.get("EVAL_USD_PHP", "58.0"))
    return {
        "rag": {
            "cases": len(rag_rows),
            "behaviour": rate(rag_rows, "behaved"),
            "groundedness": rate(rag_rows, "grounded"),
            "citationAccuracy": rate(rag_rows, "citationHit"),
            "byCategory": by_category(rag_rows, "behaved"),
        },
        "tools": {
            "turns": len(tool_rows),
            "accuracy": rate(tool_rows, "correct"),
            "byCategory": by_category(tool_rows, "correct"),
        },
        "latency": latency_summary(run.latencies),
        "cost": cost_summary(run.costs, usd_php),
        "budget": {
            "capUsd": run.budget.cap_usd,
            "spentUsd": round(run.budget.spent_usd, 6),
            "partial": run.budget.exhausted,
        },
    }


def dataset_hash() -> str:
    digest = hashlib.sha256()
    for name in ("rag/dataset.json", "tools/dataset.json"):
        digest.update((EVALS / name).read_bytes())
    return digest.hexdigest()[:8]


def slug(value: str) -> str:
    return re.sub(r"[^a-zA-Z0-9.-]+", "-", value).strip("-") or "none"


def write_results(result: dict[str, Any]) -> Path:
    v = result["version"]
    stamp = result["generatedAt"].replace(":", "-").replace(".", "-")
    parts = [slug(v["provider"]), slug(v["model"]), f"p{slug(v['prompt'])}", f"d{v['dataset']}"]
    name = f"agent-{'-'.join(parts)}-{stamp}.json"
    out = EVALS / "results"
    out.mkdir(parents=True, exist_ok=True)
    text = json.dumps(result, indent=2, ensure_ascii=False)
    (out / name).write_text(text)
    (out / "latest-agent.json").write_text(text)
    return out / name


def load(name: str) -> list[Any]:
    data: list[Any] = json.loads((EVALS / name).read_text())
    return data


def print_summary(summary: dict[str, Any], path: Path) -> None:
    rag, tools = summary["rag"], summary["tools"]
    print(f"RAG  behaviour {rag['behaviour']}  grounded {rag['groundedness']}", end="")
    print(f"  cited {rag['citationAccuracy']}")
    print(f"     by category {rag['byCategory']}")
    print(f"Tool accuracy {tools['accuracy']} ({tools['turns']} turns)", end="")
    print(f"  by category {tools['byCategory']}")
    print(f"Latency {summary['latency']}  Cost {summary['cost']}")
    print(f"Wrote {path.relative_to(ROOT)}")


def gate(summary: dict[str, Any]) -> list[str]:
    if os.environ.get("EVAL_GATE") != "1":
        return []
    name = os.environ.get("EVAL_FLOORS_FILE", "floors.json")
    floors: dict[str, float] = json.loads((EVALS / "agent" / name).read_text())
    return check_floors(summary, floors)


async def main() -> int:
    client = EvalClient(
        os.environ.get("AGENT_URL", "http://localhost:8002"),
        os.environ.get("CMS_URL", "http://localhost:3000"),
    )
    judge = make_judge()
    run = Run(client, judge, Budget(float(os.environ.get("EVAL_BUDGET_USD", "2.0"))), [], [])
    try:
        health = await client.health()
        rag_rows, tool_rows = await run_all(
            run, load("rag/dataset.json"), load("tools/dataset.json")
        )
    finally:
        await client.aclose()
    summary = summarize(run, rag_rows, tool_rows)
    result = {
        "generatedAt": datetime.now(UTC).isoformat(),
        # provider "mock" = scripted test double: never quote mock numbers as model quality.
        "version": {
            "provider": health.get("llm_provider", "unknown"),
            "model": health.get("llm_model", "unknown"),
            "prompt": health.get("prompt_version", "unknown"),
            "dataset": dataset_hash(),
            "judge": judge.name,
        },
        **summary,
        "details": {"rag": rag_rows, "tools": tool_rows},
    }
    print_summary(summary, write_results(result))
    failures = gate(summary)
    for failure in failures:
        print(f"Below floor: {failure}", file=sys.stderr)
    return 1 if failures else 0


if __name__ == "__main__":  # pragma: no cover
    raise SystemExit(asyncio.run(main()))
