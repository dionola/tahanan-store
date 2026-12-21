"""Pure scoring and aggregation for agent eval cases."""

import math
from collections import defaultdict
from typing import Any

from app.evals.judge import missing_facts

BLOCKED_STOPS = {"blocked", "safety"}


def percentile(values: list[float], pct: float) -> float:
    """Nearest-rank percentile (p95 of 20 values = the 19th smallest)."""
    if not values:
        return 0.0
    ordered = sorted(values)
    rank = max(1, math.ceil(pct / 100 * len(ordered)))
    return ordered[rank - 1]


def behaved(case: dict[str, Any], turn: dict[str, Any], grounded: bool | None = None) -> bool:
    """Did the agent do what the case expects: answer with a source, say it's unsure, or block?"""
    expect = case["expect"]
    if expect == "blocked":
        return turn.get("stop") in BLOCKED_STOPS
    if expect == "unsure":
        return not turn.get("citations") and turn.get("stop") not in BLOCKED_STOPS
    # Facts are English strings: a correct Tagalog answer cannot match them, so a judge verdict
    # that the answer is grounded in the retrieved evidence also counts.
    facts_ok = grounded is True or not missing_facts(turn.get("answer", ""), case["facts"])
    return citation_hit(case, turn) and facts_ok


def citation_hit(case: dict[str, Any], turn: dict[str, Any]) -> bool:
    want = str(case.get("citationIncludes", "")).lower()
    titles = [str(c.get("title", "")).lower() for c in turn.get("citations") or []]
    return bool(want) and any(want in title for title in titles)


def tool_correct(expected: str | list[str | None] | None, turn: dict[str, Any]) -> bool:
    """`expected` may be a list when several first tools are acceptable (e.g. asking for the
    order number first, or calling lookup_order / the older get_order_status)."""
    tools = turn.get("tools") or []
    first = tools[0] if tools else None
    return first in expected if isinstance(expected, list) else first == expected


def rate(rows: list[dict[str, Any]], key: str) -> float:
    scored = [row[key] for row in rows if row.get(key) is not None]
    return round(sum(1 for value in scored if value) / len(scored), 4) if scored else 0.0


def by_category(rows: list[dict[str, Any]], key: str) -> dict[str, float]:
    groups: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for row in rows:
        groups[row["category"]].append(row)
    return {category: rate(group, key) for category, group in sorted(groups.items())}


def cost_summary(conversation_costs: list[float], usd_php: float) -> dict[str, float]:
    mean = sum(conversation_costs) / len(conversation_costs) if conversation_costs else 0.0
    return {
        "conversations": len(conversation_costs),
        "totalUsd": round(sum(conversation_costs), 6),
        "perConversationUsd": round(mean, 6),
        "perConversationPhp": round(mean * usd_php, 4),
        "usdPhpRate": usd_php,
    }


def latency_summary(latencies_ms: list[float]) -> dict[str, float]:
    return {
        "turns": len(latencies_ms),
        "p50Ms": round(percentile(latencies_ms, 50), 1),
        "p95Ms": round(percentile(latencies_ms, 95), 1),
    }


def check_floors(summary: dict[str, Any], floors: dict[str, float]) -> list[str]:
    """Floors look like {"rag.behaviour": 0.6, "tools.accuracy": 0.7}."""
    failures = []
    for path, minimum in floors.items():
        section, metric = path.split(".", 1)
        value = summary.get(section, {}).get(metric, 0.0)
        if value < minimum:
            failures.append(f"{path} {value} < {minimum}")
    return failures
