"""OpenAI Chat Completions adapter, shared by OpenAI and Azure OpenAI / Foundry.

Docs: https://platform.openai.com/docs/guides/function-calling (streaming + tools)
Azure: https://learn.microsoft.com/azure/ai-foundry/openai/how-to/function-calling
"""

import json
from collections.abc import AsyncIterator, Iterable
from typing import Any

import openai

from app.llm.errors import FatalLLMError, LLMError, RetryableLLMError
from app.llm.messages import (
    ChatRequest,
    Message,
    StopEvent,
    StreamEvent,
    TextDelta,
    ToolCall,
    ToolCallEvent,
    Usage,
    UsageEvent,
)

STOP_REASONS = {"tool_calls": "tool_use", "stop": "end_turn", "length": "max_tokens"}
RETRYABLE = (
    openai.APITimeoutError,
    openai.APIConnectionError,
    openai.RateLimitError,
    openai.InternalServerError,
)


def _message(message: Message) -> dict[str, Any]:
    if message.role == "tool":
        return {"role": "tool", "tool_call_id": message.tool_call_id, "content": message.content}
    out: dict[str, Any] = {"role": message.role, "content": message.content or None}
    if message.tool_calls:
        out["tool_calls"] = [
            {
                "id": call.id,
                "type": "function",
                "function": {"name": call.name, "arguments": json.dumps(call.arguments)},
            }
            for call in message.tool_calls
        ]
    return out


def to_openai_messages(system: str, messages: Iterable[Message]) -> list[dict[str, Any]]:
    head = [{"role": "system", "content": system}] if system else []
    return [*head, *(_message(m) for m in messages)]


def build_request(model: str, request: ChatRequest, send_temperature: bool) -> dict[str, Any]:
    body: dict[str, Any] = {
        "model": model,
        "messages": to_openai_messages(request.system, request.messages),
        "max_completion_tokens": request.max_tokens,
        "stream": True,
        "stream_options": {"include_usage": True},
    }
    if send_temperature:
        body["temperature"] = request.temperature
    if request.tools:
        body["tools"] = [
            {
                "type": "function",
                "function": {
                    "name": t.name,
                    "description": t.description,
                    "parameters": t.parameters,
                },
            }
            for t in request.tools
        ]
    return body


class _ToolAccumulator:
    """Tool calls stream as fragments keyed by index: id/name first, then argument text."""

    def __init__(self) -> None:
        self.parts: dict[int, dict[str, str]] = {}

    def add(self, fragment: Any) -> None:
        slot = self.parts.setdefault(fragment.index, {"id": "", "name": "", "args": ""})
        slot["id"] = fragment.id or slot["id"]
        function = fragment.function
        if function is not None:
            slot["name"] = function.name or slot["name"]
            slot["args"] += function.arguments or ""

    def events(self) -> list[StreamEvent]:
        return [
            ToolCallEvent(
                ToolCall(id=p["id"], name=p["name"], arguments=json.loads(p["args"] or "{}"))
            )
            for _, p in sorted(self.parts.items())
        ]


def _usage(usage: Any) -> UsageEvent:
    details = getattr(usage, "prompt_tokens_details", None)
    cached = getattr(details, "cached_tokens", 0) or 0
    return UsageEvent(
        Usage(
            input_tokens=usage.prompt_tokens,
            output_tokens=usage.completion_tokens,
            cache_read_tokens=cached,
        )
    )


def _choice_events(choice: Any, tools: _ToolAccumulator) -> list[StreamEvent]:
    delta = choice.delta
    for fragment in delta.tool_calls or []:
        tools.add(fragment)
    out: list[StreamEvent] = [TextDelta(delta.content)] if delta.content else []
    if choice.finish_reason:
        reason = STOP_REASONS.get(choice.finish_reason, choice.finish_reason)
        out += [*tools.events(), StopEvent(reason)]
    return out


def translate(chunk: Any, tools: _ToolAccumulator) -> list[StreamEvent]:
    out = [event for choice in chunk.choices for event in _choice_events(choice, tools)]
    if getattr(chunk, "usage", None):
        out.append(_usage(chunk.usage))
    return out


def map_error(error: Exception) -> LLMError:
    kind = RetryableLLMError if isinstance(error, RETRYABLE) else FatalLLMError
    return kind(f"openai-compatible {type(error).__name__}: {error}")


class OpenAICompatProvider:
    """`client` is an `openai.AsyncOpenAI` or `openai.AsyncAzureOpenAI` (max_retries=0)."""

    def __init__(self, name: str, model: str, client: Any, send_temperature: bool = False) -> None:
        self.name = name
        self.model = model  # Azure: the *deployment* name
        self._client = client
        self._send_temperature = send_temperature

    async def stream(self, request: ChatRequest) -> AsyncIterator[StreamEvent]:
        tools = _ToolAccumulator()
        try:
            body = build_request(self.model, request, self._send_temperature)
            response = await self._client.chat.completions.create(**body)
            async for chunk in response:
                for event in translate(chunk, tools):
                    yield event
        except openai.OpenAIError as error:
            raise map_error(error) from error
