"""Amazon Bedrock Converse / ConverseStream adapter (Claude, Nova, ... on Bedrock).

Docs: https://docs.aws.amazon.com/bedrock/latest/userguide/conversation-inference.html
"""

import json
from collections.abc import AsyncIterator, Callable, Iterable
from typing import Any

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
from app.llm.threading_bridge import iterate_in_thread

RETRYABLE_CODES = {
    "ThrottlingException",
    "ServiceUnavailableException",
    "InternalServerException",
    "ModelNotReadyException",
    "ModelTimeoutException",
    "ModelStreamErrorException",
}
STREAM_ERRORS = {
    "internalServerException",
    "modelStreamErrorException",
    "throttlingException",
    "serviceUnavailableException",
    "validationException",
}
CACHE_POINT = {"cachePoint": {"type": "default"}}


def _assistant_blocks(message: Message) -> list[dict[str, Any]]:
    blocks: list[dict[str, Any]] = [{"text": message.content}] if message.content else []
    for call in message.tool_calls:
        blocks.append(
            {"toolUse": {"toolUseId": call.id, "name": call.name, "input": call.arguments}}
        )
    return blocks


def _tool_result_block(message: Message) -> dict[str, Any]:
    return {
        "toolResult": {
            "toolUseId": message.tool_call_id,
            "content": [{"text": message.content}],
        }
    }


def to_bedrock_messages(messages: Iterable[Message]) -> list[dict[str, Any]]:
    """Tool results become `user` messages; consecutive ones share one message."""
    out: list[dict[str, Any]] = []
    for message in messages:
        if message.role == "assistant":
            out.append({"role": "assistant", "content": _assistant_blocks(message)})
            continue
        block = _tool_result_block(message) if message.role == "tool" else {"text": message.content}
        if out and out[-1]["role"] == "user" and message.role == "tool":
            out[-1]["content"].append(block)
        else:
            out.append({"role": "user", "content": [block]})
    return out


Guardrail = tuple[str, str]  # (guardrail id, version)


def guard_latest_user_text(messages: list[dict[str, Any]]) -> None:
    """Mark only the shopper's latest message for guardrail input checks, so history and
    tool results aren't re-billed on every call (docs/DECISIONS.md D37)."""
    for message in reversed(messages):
        if message["role"] != "user":
            continue
        for index, block in enumerate(message["content"]):
            if "text" in block:
                message["content"][index] = {"guardContent": {"text": {"text": block["text"]}}}
                return


def build_request(
    model: str, request: ChatRequest, cache: bool, guardrail: Guardrail | None = None
) -> dict[str, Any]:
    body: dict[str, Any] = {
        "modelId": model,
        "messages": to_bedrock_messages(request.messages),
        "inferenceConfig": {"maxTokens": request.max_tokens, "temperature": request.temperature},
    }
    if guardrail:
        guard_latest_user_text(body["messages"])
        body["guardrailConfig"] = {
            "guardrailIdentifier": guardrail[0],
            "guardrailVersion": guardrail[1],
            "streamProcessingMode": "sync",  # chunks are checked before we receive them
        }
    if request.system:
        body["system"] = [{"text": request.system}, *([CACHE_POINT] if cache else [])]
    if request.tools:
        tools: list[dict[str, Any]] = [
            {
                "toolSpec": {
                    "name": t.name,
                    "description": t.description,
                    "inputSchema": {"json": t.parameters},
                }
            }
            for t in request.tools
        ]
        # Nova rejects a cachePoint inside toolConfig; only Anthropic models take one.
        tool_cache = [CACHE_POINT] if cache and "anthropic" in model else []
        body["toolConfig"] = {"tools": [*tools, *tool_cache]}
    return body


class _StreamState:
    """Accumulates tool-use input JSON, which arrives in pieces per content block."""

    def __init__(self) -> None:
        self.tools: dict[int, dict[str, str]] = {}

    def start(self, event: dict[str, Any]) -> list[StreamEvent]:
        tool = event.get("start", {}).get("toolUse")
        if tool:
            self.tools[event["contentBlockIndex"]] = {
                "id": tool["toolUseId"],
                "name": tool["name"],
                "input": "",
            }
        return []

    def delta(self, event: dict[str, Any]) -> list[StreamEvent]:
        delta = event.get("delta", {})
        if "text" in delta:
            return [TextDelta(delta["text"])]
        if "toolUse" in delta:
            self.tools[event["contentBlockIndex"]]["input"] += delta["toolUse"].get("input", "")
        return []

    def stop(self, event: dict[str, Any]) -> list[StreamEvent]:
        tool = self.tools.pop(event.get("contentBlockIndex", -1), None)
        if not tool:
            return []
        args = json.loads(tool["input"]) if tool["input"] else {}
        return [ToolCallEvent(ToolCall(id=tool["id"], name=tool["name"], arguments=args))]


def _usage(event: dict[str, Any]) -> list[StreamEvent]:
    usage = event.get("usage", {})
    return [
        UsageEvent(
            Usage(
                input_tokens=usage.get("inputTokens", 0),
                output_tokens=usage.get("outputTokens", 0),
                cache_read_tokens=usage.get("cacheReadInputTokens", 0),
                cache_write_tokens=usage.get("cacheWriteInputTokens", 0),
            )
        )
    ]


def _stop(event: dict[str, Any]) -> list[StreamEvent]:
    return [StopEvent(event.get("stopReason", ""))]


def translate(raw: dict[str, Any], state: _StreamState) -> list[StreamEvent]:
    """Map one ConverseStream event to provider-neutral events."""
    error = STREAM_ERRORS.intersection(raw)
    if error:
        name = error.pop()
        kind = FatalLLMError if name == "validationException" else RetryableLLMError
        raise kind(f"bedrock stream {name}: {raw[name]}")
    handlers: dict[str, Callable[[dict[str, Any]], list[StreamEvent]]] = {
        "contentBlockStart": state.start,
        "contentBlockDelta": state.delta,
        "contentBlockStop": state.stop,
        "messageStop": _stop,
        "metadata": _usage,
    }
    return [ev for key, handler in handlers.items() if key in raw for ev in handler(raw[key])]


def map_client_error(error: Exception) -> LLMError:
    code = getattr(error, "response", {}).get("Error", {}).get("Code", "")
    kind = RetryableLLMError if code in RETRYABLE_CODES else FatalLLMError
    return kind(f"bedrock {code or type(error).__name__}: {error}")


class BedrockProvider:
    def __init__(
        self,
        model: str,
        client: Any,
        cache_prompts: bool = True,
        guardrail: Guardrail | None = None,
    ) -> None:
        self.name = "bedrock"
        self.model = model
        self._client = client  # boto3 "bedrock-runtime" client (or a test fake)
        self._cache = cache_prompts
        self._guardrail = guardrail

    async def stream(self, request: ChatRequest) -> AsyncIterator[StreamEvent]:
        body = build_request(self.model, request, self._cache, self._guardrail)
        state = _StreamState()
        try:
            async for raw in iterate_in_thread(
                lambda: self._client.converse_stream(**body)["stream"]
            ):
                for event in translate(raw, state):
                    yield event
        except LLMError:
            raise
        except Exception as error:  # noqa: BLE001 - botocore errors are mapped
            raise map_client_error(error) from error
