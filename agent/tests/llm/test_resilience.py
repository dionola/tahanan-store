import asyncio
from collections.abc import AsyncIterator

import pytest

from app.llm import metrics
from app.llm.base import collect
from app.llm.errors import FatalLLMError, LLMUnavailableError, RetryableLLMError
from app.llm.messages import ChatRequest, Message, StopEvent, StreamEvent, TextDelta
from app.llm.mock import MockProvider
from app.llm.resilience import ResilientProvider, RetryPolicy

REQUEST = ChatRequest(messages=(Message("user", "hello"),))
FAST = RetryPolicy(max_attempts=3, base_delay=0, max_delay=0, first_event_timeout=1)


@pytest.fixture(autouse=True)
def _clean_metrics() -> None:
    metrics.reset()


async def test_success_passes_events_through() -> None:
    result = await collect(ResilientProvider([MockProvider()], FAST), REQUEST)
    assert result.text.strip() == "[mock] hello"
    assert result.stop_reason == "end_turn"
    assert metrics.snapshot() == {"success:mock": 1}


async def test_retryable_error_is_retried() -> None:
    flaky = MockProvider(failures=[RetryableLLMError("throttled")])
    result = await collect(ResilientProvider([flaky], FAST), REQUEST)
    assert "hello" in result.text
    assert metrics.snapshot()["retry:mock"] == 1


async def test_fatal_error_falls_back_without_retry() -> None:
    primary = MockProvider(failures=[FatalLLMError("bad request")])
    backup = MockProvider(model="backup")
    result = await collect(ResilientProvider([primary, backup], FAST), REQUEST)
    assert "hello" in result.text
    assert len(primary.requests) == 1
    assert len(backup.requests) == 1


async def test_unexpected_exception_is_treated_as_fatal() -> None:
    primary = MockProvider(failures=[KeyError("boom")])
    with pytest.raises(LLMUnavailableError):
        await collect(ResilientProvider([primary], FAST), REQUEST)
    assert metrics.snapshot()["error:mock"] == 1


async def test_exhausted_retries_raise_unavailable() -> None:
    always = MockProvider(failures=[RetryableLLMError("x")] * 3)
    with pytest.raises(LLMUnavailableError):
        await collect(ResilientProvider([always], FAST), REQUEST)
    assert metrics.snapshot()["exhausted:mock"] == 1


class _MidStreamFailure:
    name = "partial"
    model = "p"

    async def stream(self, request: ChatRequest) -> AsyncIterator[StreamEvent]:
        yield TextDelta("half an ")
        raise RetryableLLMError("connection reset")


async def test_failure_after_first_token_is_not_retried() -> None:
    with pytest.raises(RetryableLLMError):
        await collect(ResilientProvider([_MidStreamFailure(), MockProvider()], FAST), REQUEST)


class _Silent:
    name = "silent"
    model = "s"

    async def stream(self, request: ChatRequest) -> AsyncIterator[StreamEvent]:
        await asyncio.sleep(5)
        yield StopEvent("end_turn")


async def test_first_event_timeout_triggers_fallback() -> None:
    policy = RetryPolicy(max_attempts=1, first_event_timeout=0.01)
    result = await collect(ResilientProvider([_Silent(), MockProvider()], policy), REQUEST)
    assert "hello" in result.text
    assert metrics.snapshot()["retry:silent"] == 1


def test_backoff_is_bounded_full_jitter() -> None:
    policy = RetryPolicy(base_delay=0.5, max_delay=4)
    assert all(0 <= policy.backoff(n) <= 4 for n in range(10))


def test_chain_must_not_be_empty() -> None:
    with pytest.raises(ValueError):
        ResilientProvider([])
