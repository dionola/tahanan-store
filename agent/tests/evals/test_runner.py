import json
from pathlib import Path
from typing import Any

import httpx
import pytest
import respx

from app.evals import compare, runner
from app.evals.client import EvalClient
from app.evals.judge import HeuristicJudge, LLMJudge

RAG = [
    {
        "query": "COD?",
        "category": "en",
        "expect": "answer",
        "citationIncludes": "COD",
        "facts": ["5,000"],
    },
    {"query": "weather?", "category": "out_of_scope", "expect": "unsure", "facts": []},
]
TOOLS = [
    {"category": "cart", "turns": [{"query": "cart?", "expectedTool": "get_cart"}]},
    {
        "category": "multi",
        "turns": [{"query": "a", "expectedTool": None}, {"query": "b", "expectedTool": "x"}],
    },
]


class FakeClient:
    def __init__(self, cost: float = 0.001) -> None:
        self.cost, self.sessions = cost, 0

    async def health(self) -> dict[str, Any]:
        return {"llm_provider": "mock", "llm_model": "mock", "prompt_version": "p1"}

    async def new_session(self) -> str:
        self.sessions += 1
        return f"s{self.sessions}"

    async def turn(self, identity: str, message: str) -> dict[str, Any]:
        cod = message == "COD?"
        return {
            "answer": "COD under ₱5,000." if cod else "Sorry.",
            "citations": [{"title": "Do you accept COD?"}] if cod else [],
            "tools": ["get_cart"] if message == "cart?" else [],
            "evidence": [json.dumps({"text": "PHP 5,000"})] if cod else [],
            "stop": "",
            "usage": {"costUsd": self.cost},
            "latencyMs": 10.0,
        }

    async def aclose(self) -> None:
        return None


def make_run(cost: float = 0.001, cap: float = 2.0) -> runner.Run:
    return runner.Run(FakeClient(cost), HeuristicJudge(), runner.Budget(cap), [], [])  # type: ignore[arg-type]


async def test_cases_score_and_summarize() -> None:
    run = make_run()
    rag_rows, tool_rows = await runner.run_all(run, RAG, TOOLS)
    summary = runner.summarize(run, rag_rows, tool_rows)
    assert summary["rag"]["behaviour"] == 1.0 and summary["rag"]["groundedness"] == 1.0
    assert summary["tools"]["accuracy"] == 0.6667  # rates are rounded to 4 places
    assert summary["cost"]["conversations"] == 4
    assert run.client.sessions == 4  # type: ignore[attr-defined]


async def test_budget_cap_stops_early() -> None:
    run = make_run(cost=1.0, cap=1.0)
    rag_rows, tool_rows = await runner.run_all(run, RAG, TOOLS)
    assert len(rag_rows) == 1 and tool_rows == []
    assert runner.summarize(run, rag_rows, tool_rows)["budget"]["partial"] is True


def test_results_are_versioned(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(runner, "EVALS", tmp_path)
    for name in ("rag", "tools"):
        (tmp_path / name).mkdir()
        (tmp_path / name / "dataset.json").write_text("[]")
    result = {
        "generatedAt": "2026-12-06T00:00:00+00:00",
        "version": {
            "provider": "bedrock",
            "model": "a/b:1",
            "prompt": "p1",
            "dataset": runner.dataset_hash(),
            "judge": "heuristic",
        },
        "rag": {"behaviour": 1.0, "groundedness": 0.5},
        "tools": {"accuracy": 0.75},
        "latency": {"p95Ms": 1200.0},
        "cost": {"perConversationPhp": 0.11},
        "budget": {"partial": False},
    }
    path = runner.write_results(result)
    assert path.name.startswith("agent-bedrock-a-b-1-pp1-d")
    assert (tmp_path / "results" / "latest-agent.json").exists()
    mock = {
        **result,
        "generatedAt": "2026-12-07",
        "version": {**result["version"], "provider": "mock", "model": "mock"},
    }
    stale = {**result, "version": {**result["version"], "dataset": "other"}}
    table = compare.render([result, mock, stale, {"generatedAt": "x"}][:3], runner.dataset_hash())
    assert "| bedrock | a/b:1 |" in table and "mock (mock)" in table and "0.11" in table
    (tmp_path / "results" / "junk.json").write_text("{}")
    assert len(compare.load_results(tmp_path / "results")) == 1


def test_gate_and_judge_choice(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(runner, "EVALS", tmp_path)
    (tmp_path / "agent").mkdir()
    (tmp_path / "agent" / "floors.json").write_text('{"tools.accuracy": 0.9}')
    summary = {"tools": {"accuracy": 0.5}}
    assert runner.gate(summary) == []
    monkeypatch.setenv("EVAL_GATE", "1")
    assert runner.gate(summary) == ["tools.accuracy 0.5 < 0.9"]
    assert isinstance(runner.make_judge(), HeuristicJudge)
    monkeypatch.setenv("JUDGE_PROVIDER", "mock")
    assert isinstance(runner.make_judge(), LLMJudge)


async def test_main_end_to_end(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    monkeypatch.setattr(runner, "EVALS", tmp_path)
    monkeypatch.setattr(runner, "ROOT", tmp_path)
    for name, data in (("rag", RAG), ("tools", TOOLS)):
        (tmp_path / name).mkdir()
        (tmp_path / name / "dataset.json").write_text(json.dumps(data))
    (tmp_path / "agent").mkdir()
    (tmp_path / "agent" / "floors.json").write_text('{"tools.accuracy": 0.99}')
    monkeypatch.setattr(runner, "EvalClient", lambda *a: FakeClient())
    monkeypatch.setenv("EVAL_GATE", "1")
    assert await runner.main() == 1
    assert "Below floor" in capsys.readouterr().err


@respx.mock
async def test_http_client() -> None:
    respx.get("http://agent/health").respond(json={"status": "ok"})
    respx.post("http://cms/api/store/chat/session").respond(json={"token": "tok"})
    route = respx.post("http://agent/chat/sync").respond(json={"answer": "hi"})
    client = EvalClient("http://agent/", "http://cms", httpx.AsyncClient())
    assert (await client.health())["status"] == "ok"
    assert await client.new_session() == "tok"
    turn = await client.turn("tok", "hello")
    assert turn["answer"] == "hi" and turn["latencyMs"] >= 0
    assert route.calls.last.request.headers["authorization"].startswith("Bearer ")
    await client.aclose()
