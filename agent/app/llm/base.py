from collections.abc import AsyncIterator
from typing import Protocol

from app.llm.messages import (
    ChatRequest,
    ChatResult,
    StopEvent,
    StreamEvent,
    TextDelta,
    ToolCallEvent,
    UsageEvent,
)


class ChatProvider(Protocol):
    """Async chat model with streaming and tool use."""

    name: str
    model: str

    def stream(self, request: ChatRequest) -> AsyncIterator[StreamEvent]: ...


def apply_event(result: ChatResult, event: StreamEvent) -> None:
    if isinstance(event, TextDelta):
        result.text += event.text
    elif isinstance(event, ToolCallEvent):
        result.tool_calls.append(event.call)
    elif isinstance(event, UsageEvent):
        result.usage = event.usage
    elif isinstance(event, StopEvent):
        result.stop_reason = event.reason


async def collect(provider: ChatProvider, request: ChatRequest) -> ChatResult:
    """Run a request to completion and return the whole reply."""
    result = ChatResult(provider=provider.name, model=provider.model)
    async for event in provider.stream(request):
        apply_event(result, event)
    return result
