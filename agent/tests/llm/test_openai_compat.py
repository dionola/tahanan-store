from collections.abc import AsyncIterator
from types import SimpleNamespace as NS
from typing import Any
from unittest.mock import MagicMock

import openai
import pytest

from app.llm.base import collect
from app.llm.errors import FatalLLMError, RetryableLLMError
from app.llm.messages import ChatRequest, Message, ToolCall, ToolSpec
from app.llm.openai_compat import OpenAICompatProvider, build_request, map_error, to_openai_messages

TOOL = ToolSpec("get_cart", "Cart", {"type": "object", "properties": {}})


def test_messages_include_system_tool_calls_and_results() -> None:
    out = to_openai_messages(
        "sys",
        [
            Message("user", "hi"),
            Message("assistant", "", tool_calls=(ToolCall("c1", "get_cart", {"a": 1}),)),
            Message("tool", "{}", tool_call_id="c1"),
        ],
    )
    assert out[0] == {"role": "system", "content": "sys"}
    assert out[2]["content"] is None
    assert out[2]["tool_calls"][0]["function"] == {"name": "get_cart", "arguments": '{"a": 1}'}
    assert out[3] == {"role": "tool", "tool_call_id": "c1", "content": "{}"}


def test_temperature_only_when_enabled() -> None:
    request = ChatRequest(messages=(Message("user", "x"),), tools=(TOOL,))
    assert "temperature" not in build_request("m", request, send_temperature=False)
    body = build_request("m", request, send_temperature=True)
    assert body["temperature"] == 0.2
    assert body["tools"][0]["function"]["name"] == "get_cart"
    assert body["stream_options"] == {"include_usage": True}


def _chunk(
    content: str | None = None,
    tools: list[Any] | None = None,
    finish: str | None = None,
    usage: Any = None,
) -> Any:
    choices = (
        [] if usage else [NS(delta=NS(content=content, tool_calls=tools), finish_reason=finish)]
    )
    return NS(choices=choices, usage=usage)


def _fn(index: int, id: str | None, name: str | None, args: str) -> Any:
    return NS(index=index, id=id, function=NS(name=name, arguments=args))


CHUNKS = [
    _chunk("Hello"),
    _chunk(tools=[_fn(0, "c1", "get_cart", '{"x"')]),
    _chunk(tools=[_fn(0, None, None, ": 2}")]),
    _chunk(finish="tool_calls"),
    _chunk(
        usage=NS(prompt_tokens=50, completion_tokens=5, prompt_tokens_details=NS(cached_tokens=10))
    ),
]


class FakeCompletions:
    def __init__(self, chunks: list[Any] | Exception) -> None:
        self.chunks = chunks
        self.body: dict[str, Any] = {}

    async def create(self, **body: Any) -> AsyncIterator[Any]:
        self.body = body
        if isinstance(self.chunks, Exception):
            raise self.chunks
        return self._iterate(self.chunks)

    async def _iterate(self, chunks: list[Any]) -> AsyncIterator[Any]:
        for chunk in chunks:
            yield chunk


def _client(chunks: list[Any] | Exception) -> Any:
    return NS(chat=NS(completions=FakeCompletions(chunks)))


async def test_stream_accumulates_tool_call_fragments() -> None:
    provider = OpenAICompatProvider("openai", "gpt-mini", _client(CHUNKS))
    result = await collect(provider, ChatRequest(messages=(Message("user", "x"),)))
    assert result.text == "Hello"
    assert result.tool_calls[0].arguments == {"x": 2}
    assert result.stop_reason == "tool_use"
    assert (result.usage.input_tokens, result.usage.cache_read_tokens) == (50, 10)


def _status(cls: type, code: int) -> Exception:
    response = MagicMock(status_code=code, headers={})
    return cls("nope", response=response, body=None)


async def test_errors_are_mapped() -> None:
    provider = OpenAICompatProvider(
        "azure_openai", "dep", _client(_status(openai.RateLimitError, 429))
    )
    with pytest.raises(RetryableLLMError):
        await collect(provider, ChatRequest(messages=()))
    assert isinstance(map_error(_status(openai.BadRequestError, 400)), FatalLLMError)
    assert isinstance(map_error(openai.APIConnectionError(request=MagicMock())), RetryableLLMError)
