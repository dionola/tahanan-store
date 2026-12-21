"""Vertex AI Gemini adapter (google-genai SDK, `vertexai=True`).

Docs: https://cloud.google.com/vertex-ai/generative-ai/docs/multimodal/function-calling
Gemini 3 function calls carry a `thought_signature`; it must be sent back with the call
on the next turn, so it is kept in `ToolCall.provider_meta`.
"""

import itertools
from collections.abc import AsyncIterator, Iterable
from typing import Any

from google.genai import errors as genai_errors
from google.genai import types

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

STOP_REASONS = {"STOP": "end_turn", "MAX_TOKENS": "max_tokens"}
RETRYABLE_STATUS = {408, 429}
_ids = itertools.count(1)


def _model_parts(message: Message) -> list[types.Part]:
    parts = [types.Part(text=message.content)] if message.content else []
    for call in message.tool_calls:
        parts.append(
            types.Part(
                function_call=types.FunctionCall(id=call.id, name=call.name, args=call.arguments),
                thought_signature=call.provider_meta.get("thought_signature"),
            )
        )
    return parts


def _tool_part(message: Message) -> types.Part:
    return types.Part(
        function_response=types.FunctionResponse(
            id=message.tool_call_id, name=message.tool_name, response={"result": message.content}
        )
    )


def to_contents(messages: Iterable[Message]) -> list[types.Content]:
    out: list[types.Content] = []
    for message in messages:
        if message.role == "assistant":
            out.append(types.Content(role="model", parts=_model_parts(message)))
            continue
        part = _tool_part(message) if message.role == "tool" else types.Part(text=message.content)
        if out and out[-1].role == "user" and message.role == "tool" and out[-1].parts is not None:
            out[-1].parts.append(part)
        else:
            out.append(types.Content(role="user", parts=[part]))
    return out


SAFETY_CATEGORIES = (
    types.HarmCategory.HARM_CATEGORY_HARASSMENT,
    types.HarmCategory.HARM_CATEGORY_HATE_SPEECH,
    types.HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT,
    types.HarmCategory.HARM_CATEGORY_DANGEROUS_CONTENT,
)


def safety_settings(threshold: str) -> list[types.SafetySetting]:
    """One threshold for the core harm categories (Vertex "safety settings")."""
    level = types.HarmBlockThreshold[threshold]
    return [types.SafetySetting(category=c, threshold=level) for c in SAFETY_CATEGORIES]


def build_config(
    request: ChatRequest, safety: list[types.SafetySetting]
) -> types.GenerateContentConfig:
    tools: list[Any] | None = None
    if request.tools:
        declarations = [
            types.FunctionDeclaration(
                name=t.name, description=t.description, parameters_json_schema=t.parameters
            )
            for t in request.tools
        ]
        tools = [types.Tool(function_declarations=declarations)]
    return types.GenerateContentConfig(
        system_instruction=request.system or None,
        tools=tools,
        max_output_tokens=request.max_tokens,
        temperature=request.temperature,
        safety_settings=safety or None,
        automatic_function_calling=types.AutomaticFunctionCallingConfig(disable=True),
    )


def _part_event(part: types.Part) -> list[StreamEvent]:
    if part.function_call is not None:
        call = part.function_call
        meta = {"thought_signature": part.thought_signature} if part.thought_signature else {}
        return [
            ToolCallEvent(
                ToolCall(
                    id=call.id or f"gemini-call-{next(_ids)}",
                    name=call.name or "",
                    arguments=dict(call.args or {}),
                    provider_meta=meta,
                )
            )
        ]
    if part.text and not part.thought:
        return [TextDelta(part.text)]
    return []


def chunk_events(chunk: types.GenerateContentResponse) -> tuple[list[StreamEvent], str]:
    """Events from one chunk, plus its finish reason ('' if not finished)."""
    feedback = chunk.prompt_feedback
    if feedback is not None and feedback.block_reason:
        return [], "SAFETY"  # the prompt itself was blocked: no candidates at all
    if not chunk.candidates or chunk.candidates[0].content is None:
        return [], ""
    candidate = chunk.candidates[0]
    if candidate.content is None:
        return [], ""
    events = [event for part in candidate.content.parts or [] for event in _part_event(part)]
    reason = candidate.finish_reason.name if candidate.finish_reason else ""
    return events, reason


def _usage(meta: types.GenerateContentResponseUsageMetadata | None) -> UsageEvent:
    meta = meta or types.GenerateContentResponseUsageMetadata()
    return UsageEvent(
        Usage(
            input_tokens=meta.prompt_token_count or 0,
            output_tokens=(meta.candidates_token_count or 0) + (meta.thoughts_token_count or 0),
            cache_read_tokens=meta.cached_content_token_count or 0,
        )
    )


def stop_reason(finish: str, saw_tool_call: bool) -> str:
    if saw_tool_call:
        return "tool_use"
    return STOP_REASONS.get(finish, finish.lower() or "end_turn")


def map_error(error: Exception) -> LLMError:
    code = getattr(error, "code", 0) or 0
    retryable = isinstance(error, genai_errors.ServerError) or code in RETRYABLE_STATUS
    kind = RetryableLLMError if retryable else FatalLLMError
    return kind(f"vertex {type(error).__name__} {code}: {error}")


class VertexProvider:
    """`client` is a `google.genai.Client(vertexai=True, project=..., location=...)`."""

    def __init__(
        self, model: str, client: Any, safety: list[types.SafetySetting] | None = None
    ) -> None:
        self.name = "vertex"
        self.model = model
        self._client = client
        self._safety = safety or []

    async def stream(self, request: ChatRequest) -> AsyncIterator[StreamEvent]:
        finish, saw_tool, last = "", False, None
        try:
            stream = await self._client.aio.models.generate_content_stream(
                model=self.model,
                contents=to_contents(request.messages),
                config=build_config(request, self._safety),
            )
            async for chunk in stream:
                events, reason = chunk_events(chunk)
                finish, last = reason or finish, chunk.usage_metadata or last
                saw_tool = saw_tool or any(isinstance(e, ToolCallEvent) for e in events)
                for event in events:
                    yield event
        except genai_errors.APIError as error:
            raise map_error(error) from error
        yield _usage(last)
        yield StopEvent(stop_reason(finish, saw_tool))
