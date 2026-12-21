from collections.abc import AsyncIterator
from types import SimpleNamespace as NS
from typing import Any

import pytest
from google.genai import errors as genai_errors
from google.genai import types

from app.llm.base import collect
from app.llm.errors import FatalLLMError, RetryableLLMError
from app.llm.messages import ChatRequest, Message, ToolCall, ToolSpec
from app.llm.vertex import (
    SAFETY_CATEGORIES,
    VertexProvider,
    build_config,
    map_error,
    safety_settings,
    stop_reason,
    to_contents,
)

TOOL = ToolSpec(
    "check_stock", "Stock", {"type": "object", "properties": {"slug": {"type": "string"}}}
)


def test_contents_keep_thought_signature_and_group_tool_results() -> None:
    call = ToolCall("g1", "check_stock", {"slug": "a"}, provider_meta={"thought_signature": b"sig"})
    out = to_contents(
        [
            Message("user", "hi"),
            Message("assistant", "", tool_calls=(call,)),
            Message("tool", "5", tool_call_id="g1", tool_name="check_stock"),
            Message("tool", "6", tool_call_id="g2", tool_name="check_stock"),
        ]
    )
    assert [c.role for c in out] == ["user", "model", "user"]
    assert out[1].parts[0].thought_signature == b"sig"
    assert out[2].parts[1].function_response.response == {"result": "6"}


def test_config_disables_automatic_function_calling() -> None:
    config = build_config(ChatRequest(messages=(), system="s", tools=(TOOL,)), [])
    assert config.automatic_function_calling.disable is True
    assert config.tools[0].function_declarations[0].parameters_json_schema == TOOL.parameters
    assert build_config(ChatRequest(messages=()), []).tools is None


def _response(
    parts: list[types.Part], finish: str | None = None, usage: Any = None
) -> types.GenerateContentResponse:
    return types.GenerateContentResponse(
        candidates=[
            types.Candidate(content=types.Content(role="model", parts=parts), finish_reason=finish)
        ],
        usage_metadata=usage,
    )


CHUNKS = [
    types.GenerateContentResponse(candidates=[]),
    _response([types.Part(text="thinking", thought=True), types.Part(text="Hi ")]),
    _response(
        [
            types.Part(
                function_call=types.FunctionCall(name="check_stock", args={"slug": "x"}),
                thought_signature=b"s1",
            )
        ],
        finish="STOP",
        usage=types.GenerateContentResponseUsageMetadata(
            prompt_token_count=40, candidates_token_count=4, thoughts_token_count=3
        ),
    ),
]


def _client(chunks: list[Any] | Exception) -> Any:
    async def generate_content_stream(**kwargs: Any) -> AsyncIterator[Any]:
        if isinstance(chunks, Exception):
            raise chunks

        async def iterate() -> AsyncIterator[Any]:
            for chunk in chunks:
                yield chunk

        return iterate()

    return NS(aio=NS(models=NS(generate_content_stream=generate_content_stream)))


async def test_stream_skips_thoughts_and_reports_tool_use() -> None:
    result = await collect(
        VertexProvider("gemini-flash", _client(CHUNKS)), ChatRequest(messages=())
    )
    assert result.text == "Hi "
    assert result.tool_calls[0].provider_meta == {"thought_signature": b"s1"}
    assert result.tool_calls[0].id.startswith("gemini-call-")
    assert result.stop_reason == "tool_use"
    assert (result.usage.input_tokens, result.usage.output_tokens) == (40, 7)


def test_stop_reasons() -> None:
    assert stop_reason("MAX_TOKENS", False) == "max_tokens"
    assert stop_reason("SAFETY", False) == "safety"
    assert stop_reason("", False) == "end_turn"


async def test_errors_are_mapped() -> None:
    server = genai_errors.ServerError(503, {"error": {"message": "busy"}})
    with pytest.raises(RetryableLLMError):
        await collect(VertexProvider("m", _client(server)), ChatRequest(messages=()))
    assert isinstance(map_error(genai_errors.ClientError(429, {"error": {}})), RetryableLLMError)
    assert isinstance(map_error(genai_errors.ClientError(400, {"error": {}})), FatalLLMError)


async def test_blocked_prompt_ends_as_safety() -> None:
    blocked = types.GenerateContentResponse(
        prompt_feedback=types.GenerateContentResponsePromptFeedback(
            block_reason=types.BlockedReason.JAILBREAK
        )
    )
    result = await collect(VertexProvider("gemini", _client([blocked])), ChatRequest(messages=()))
    assert result.stop_reason == "safety"
    assert result.text == ""


def test_safety_settings_cover_core_categories() -> None:
    settings = safety_settings("BLOCK_MEDIUM_AND_ABOVE")
    assert {s.category for s in settings} == set(SAFETY_CATEGORIES)
    assert {s.threshold for s in settings} == {types.HarmBlockThreshold.BLOCK_MEDIUM_AND_ABOVE}
    config = build_config(ChatRequest(messages=()), settings)
    assert config.safety_settings == settings
