"""Timeouts, retries with full jitter, and a fallback provider.

Retries happen only before the first event is streamed. Once text has reached the user we
can't silently restart, so a mid-stream failure is raised instead.
"""

import asyncio
import random
from collections.abc import AsyncIterator
from dataclasses import dataclass

from app.llm import metrics
from app.llm.base import ChatProvider
from app.llm.errors import FatalLLMError, LLMError, LLMUnavailableError, RetryableLLMError
from app.llm.messages import ChatRequest, StreamEvent


@dataclass(frozen=True)
class RetryPolicy:
    max_attempts: int = 3
    base_delay: float = 0.5
    max_delay: float = 4.0
    first_event_timeout: float = 15.0  # seconds to the first streamed event
    idle_timeout: float = 30.0  # max gap between later events

    def backoff(self, attempt: int) -> float:
        """Full jitter: uniform(0, min(cap, base * 2**attempt))."""
        return random.uniform(0, min(self.max_delay, self.base_delay * 2**attempt))


async def _next_event(stream: AsyncIterator[StreamEvent], timeout: float) -> StreamEvent:
    try:
        return await asyncio.wait_for(anext(stream), timeout)
    except TimeoutError as error:
        raise RetryableLLMError(f"no event within {timeout}s") from error


async def _guarded(
    provider: ChatProvider, request: ChatRequest, policy: RetryPolicy
) -> AsyncIterator[StreamEvent]:
    stream = aiter(provider.stream(request))
    timeout = policy.first_event_timeout
    while True:
        try:
            event = await _next_event(stream, timeout)
        except StopAsyncIteration:
            return
        timeout = policy.idle_timeout
        yield event


@dataclass
class _Outcome:
    done: bool = False


def _as_llm_error(error: Exception) -> LLMError:
    """Adapters map SDK errors; anything unexpected is treated as non-retryable."""
    return error if isinstance(error, LLMError) else FatalLLMError(repr(error))


def _should_retry(provider: str, error: LLMError, started: bool) -> bool:
    """Decide what to do with a failed attempt. Raises if text was already streamed."""
    if started:
        metrics.record("error", provider, f"mid-stream {error!r}")
        raise error
    if isinstance(error, RetryableLLMError):
        metrics.record("retry", provider, repr(error))
        return True
    metrics.record("error", provider, repr(error))
    return False


class ResilientProvider:
    """Wraps a chain of providers: retry the current one, then fall back to the next."""

    def __init__(self, chain: list[ChatProvider], policy: RetryPolicy | None = None) -> None:
        if not chain:
            raise ValueError("at least one provider is required")
        self._chain = chain
        self.policy = policy or RetryPolicy()
        self.name = chain[0].name
        self.model = chain[0].model

    async def stream(self, request: ChatRequest) -> AsyncIterator[StreamEvent]:
        for provider in self._chain:
            outcome = _Outcome()
            async for event in self._attempts(provider, request, outcome):
                yield event
            if outcome.done:
                return
        raise LLMUnavailableError("all providers failed")

    async def _attempts(
        self, provider: ChatProvider, request: ChatRequest, outcome: _Outcome
    ) -> AsyncIterator[StreamEvent]:
        for attempt in range(self.policy.max_attempts):
            started = False
            try:
                async for event in _guarded(provider, request, self.policy):
                    started = True
                    yield event
                metrics.record("success", provider.name)
                outcome.done = True
                return
            except Exception as raw:  # noqa: BLE001 - mapped and recorded
                if not _should_retry(provider.name, _as_llm_error(raw), started):
                    return
                await asyncio.sleep(self.policy.backoff(attempt))
        metrics.record("exhausted", provider.name)
