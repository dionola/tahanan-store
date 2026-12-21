from typing import Any

import pytest

from app.llm.base import collect
from app.llm.bedrock import BedrockProvider, build_request, map_client_error, to_bedrock_messages
from app.llm.errors import FatalLLMError, RetryableLLMError
from app.llm.messages import ChatRequest, Message, ToolCall, ToolSpec

TOOL = ToolSpec("search_products", "Search", {"type": "object", "properties": {}})
CONVERSATION = (
    Message("user", "white linen shirt?"),
    Message(
        "assistant",
        "Let me check.",
        tool_calls=(ToolCall("t1", "search_products", {"q": "linen"}),),
    ),
    Message("tool", '{"products": []}', tool_call_id="t1"),
    Message("tool", "second", tool_call_id="t2"),
)


def test_tool_results_are_grouped_into_one_user_message() -> None:
    out = to_bedrock_messages(CONVERSATION)
    assert [m["role"] for m in out] == ["user", "assistant", "user"]
    assert out[1]["content"][1]["toolUse"] == {
        "toolUseId": "t1",
        "name": "search_products",
        "input": {"q": "linen"},
    }
    assert [b["toolResult"]["toolUseId"] for b in out[2]["content"]] == ["t1", "t2"]


def test_build_request_adds_cache_points_and_tools() -> None:
    body = build_request(
        "anthropic.m", ChatRequest(messages=CONVERSATION, system="sys", tools=(TOOL,)), cache=True
    )
    assert body["system"][-1] == {"cachePoint": {"type": "default"}}
    assert body["toolConfig"]["tools"][0]["toolSpec"]["inputSchema"]["json"] == TOOL.parameters
    assert body["toolConfig"]["tools"][-1] == {"cachePoint": {"type": "default"}}
    # Nova rejects a cachePoint inside toolConfig, so only Anthropic models get one there.
    nova = build_request(
        "amazon.nova", ChatRequest(messages=CONVERSATION, system="sys", tools=(TOOL,)), cache=True
    )
    assert all("cachePoint" not in t for t in nova["toolConfig"]["tools"])
    plain = build_request("m", ChatRequest(messages=CONVERSATION), cache=False)
    assert "system" not in plain and "toolConfig" not in plain


class FakeBedrock:
    def __init__(self, events: list[dict[str, Any]] | Exception) -> None:
        self.events = events
        self.calls: list[dict[str, Any]] = []

    def converse_stream(self, **body: Any) -> dict[str, Any]:
        self.calls.append(body)
        if isinstance(self.events, Exception):
            raise self.events
        return {"stream": iter(self.events)}


STREAM = [
    {"messageStart": {"role": "assistant"}},
    {"contentBlockDelta": {"delta": {"text": "Checking "}, "contentBlockIndex": 0}},
    {"contentBlockStop": {"contentBlockIndex": 0}},
    {
        "contentBlockStart": {
            "start": {"toolUse": {"toolUseId": "t9", "name": "check_stock"}},
            "contentBlockIndex": 1,
        }
    },
    {
        "contentBlockDelta": {
            "delta": {"toolUse": {"input": '{"slug": "li'}},
            "contentBlockIndex": 1,
        }
    },
    {"contentBlockDelta": {"delta": {"toolUse": {"input": 'nen"}'}}, "contentBlockIndex": 1}},
    {"contentBlockStop": {"contentBlockIndex": 1}},
    {"messageStop": {"stopReason": "tool_use"}},
    {"metadata": {"usage": {"inputTokens": 120, "outputTokens": 9, "cacheReadInputTokens": 100}}},
]


async def test_stream_translates_text_tool_use_and_usage() -> None:
    result = await collect(
        BedrockProvider("haiku", FakeBedrock(STREAM)), ChatRequest(messages=CONVERSATION)
    )
    assert result.text == "Checking "
    assert result.tool_calls[0].arguments == {"slug": "linen"}
    assert result.stop_reason == "tool_use"
    assert (result.usage.input_tokens, result.usage.cache_read_tokens) == (120, 100)


async def test_empty_tool_input_becomes_empty_dict() -> None:
    events = [STREAM[3], {"contentBlockStop": {"contentBlockIndex": 1}}]
    result = await collect(
        BedrockProvider("m", FakeBedrock(events)), ChatRequest(messages=CONVERSATION)
    )
    assert result.tool_calls[0].arguments == {}


@pytest.mark.parametrize(
    ("name", "kind"),
    [("throttlingException", RetryableLLMError), ("validationException", FatalLLMError)],
)
async def test_stream_error_events_are_mapped(name: str, kind: type) -> None:
    with pytest.raises(kind):
        await collect(
            BedrockProvider("m", FakeBedrock([{name: {"message": "x"}}])), ChatRequest(messages=())
        )


class FakeClientError(Exception):
    def __init__(self, code: str) -> None:
        super().__init__(code)
        self.response = {"Error": {"Code": code}}


async def test_client_errors_are_mapped() -> None:
    with pytest.raises(RetryableLLMError):
        await collect(
            BedrockProvider("m", FakeBedrock(FakeClientError("ThrottlingException"))),
            ChatRequest(messages=()),
        )
    assert isinstance(map_client_error(FakeClientError("AccessDeniedException")), FatalLLMError)
    assert isinstance(map_client_error(ValueError("x")), FatalLLMError)


def test_guardrail_checks_only_the_latest_shopper_message() -> None:
    from app.llm import ChatRequest, Message, ToolCall
    from app.llm.bedrock import build_request

    request = ChatRequest(
        messages=(
            Message("user", "old question"),
            Message("assistant", "", tool_calls=(ToolCall("t1", "get_cart", {}),)),
            Message("tool", "{}", tool_call_id="t1", tool_name="get_cart"),
            Message("assistant", "ok"),
            Message("user", "new question"),
        )
    )
    body = build_request("m", request, cache=False, guardrail=("gid", "3"))
    assert body["guardrailConfig"] == {
        "guardrailIdentifier": "gid",
        "guardrailVersion": "3",
        "streamProcessingMode": "sync",
    }
    assert body["messages"][-1]["content"] == [{"guardContent": {"text": {"text": "new question"}}}]
    assert body["messages"][0]["content"] == [{"text": "old question"}]
    assert "guardrailConfig" not in build_request("m", request, cache=False)
