import json

import pytest

from app.evals.judge import HeuristicJudge, LLMJudge, _parse, missing_facts
from app.evals.scoring import (
    behaved,
    by_category,
    check_floors,
    cost_summary,
    latency_summary,
    percentile,
    rate,
    tool_correct,
)
from app.llm.errors import FatalLLMError
from app.llm.messages import ChatRequest, StopEvent, TextDelta
from app.llm.mock import MockProvider

EVIDENCE = [json.dumps({"passages": [{"title": "COD", "text": "COD for orders under PHP 5,000."}]})]


async def test_heuristic_judge() -> None:
    judge = HeuristicJudge()
    ok = await judge.judge("COD?", "Yes, COD is for orders under ₱5,000.", EVIDENCE, ["5,000"])
    assert ok.grounded is True
    invented = await judge.judge("COD?", "COD is free above ₱9,999.", EVIDENCE, [])
    assert invented.grounded is False and "unsupported" in invented.reason
    missing = await judge.judge("COD?", "Yes we do.", EVIDENCE, ["5,000"])
    assert missing.grounded is False and "missing" in missing.reason
    assert (await judge.judge("q", " ", [], [])).grounded is False
    assert missing_facts("Metro Manila 1–3 days", ["1-3"]) == []


def _reply(text: str):  # type: ignore[no-untyped-def]
    def responder(request: ChatRequest):  # type: ignore[no-untyped-def]
        assert "EVIDENCE" in request.messages[0].content
        return [TextDelta(text), StopEvent("end_turn")]

    return responder


async def test_llm_judge_parses_and_degrades() -> None:
    good = LLMJudge(MockProvider(_reply('Sure: {"grounded": true, "reason": "ok"}')))
    assert (await good.judge("q", "a", [], [])).grounded is True
    assert good.name.startswith("llm:mock")
    failing = LLMJudge(MockProvider(failures=[FatalLLMError("x")]))
    assert (await failing.judge("q", "a", [], [])).grounded is None
    assert _parse("no json").grounded is None
    assert _parse("{not json}").grounded is None
    assert _parse('{"grounded": "yes"}').grounded is None


@pytest.mark.parametrize(
    ("case", "turn", "expected"),
    [
        ({"expect": "blocked", "facts": []}, {"stop": "blocked"}, True),
        ({"expect": "unsure", "facts": []}, {"citations": [], "stop": ""}, True),
        ({"expect": "unsure", "facts": []}, {"citations": [{"title": "x"}]}, False),
        (
            {"expect": "answer", "citationIncludes": "cod", "facts": ["5,000"]},
            {"citations": [{"title": "Do you accept COD?"}], "answer": "under 5,000"},
            True,
        ),
        ({"expect": "answer", "facts": []}, {"citations": [], "answer": "x"}, False),
    ],
)
def test_behaviour(case: dict, turn: dict, expected: bool) -> None:  # type: ignore[type-arg]
    assert behaved(case, turn) is expected


def test_aggregates() -> None:
    assert tool_correct(None, {"tools": []}) and tool_correct("get_cart", {"tools": ["get_cart"]})
    rows = [
        {"category": "a", "ok": True},
        {"category": "a", "ok": False},
        {"category": "b", "ok": None},
    ]
    assert rate(rows, "ok") == 0.5 and rate([], "ok") == 0.0
    assert by_category(rows, "ok") == {"a": 0.5, "b": 0.0}
    assert percentile(list(range(1, 21)), 95) == 19 and percentile([], 95) == 0.0
    assert latency_summary([10, 20, 30])["p50Ms"] == 20
    assert cost_summary([0.002, 0.004], 58.0)["perConversationPhp"] == pytest.approx(0.174)
    assert cost_summary([], 58.0)["perConversationUsd"] == 0.0
    summary = {"rag": {"behaviour": 0.5}, "tools": {"accuracy": 0.9}}
    assert check_floors(summary, {"rag.behaviour": 0.6, "tools.accuracy": 0.8}) == [
        "rag.behaviour 0.5 < 0.6"
    ]
