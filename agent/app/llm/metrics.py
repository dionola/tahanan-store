"""Tiny in-process counters. Phase 7 exports the same events through OpenTelemetry."""

import logging
from collections import Counter

logger = logging.getLogger("agent.llm")
_counts: Counter[str] = Counter()


def record(event: str, provider: str, detail: str = "") -> None:
    _counts[f"{event}:{provider}"] += 1
    log = logger.warning if event != "success" else logger.debug
    log("llm %s provider=%s %s", event, provider, detail)


def snapshot() -> dict[str, int]:
    return dict(_counts)


def reset() -> None:
    _counts.clear()
