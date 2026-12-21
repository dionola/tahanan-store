"""Graph state. Messages are stored as plain dicts so the checkpointer can persist them."""

import operator
from typing import Annotated, Any, TypedDict

from app.llm import Message, ToolCall

MessageDict = dict[str, Any]


class AgentState(TypedDict, total=False):
    messages: Annotated[list[MessageDict], operator.add]
    turns: int
    model_calls: int
    turn_tokens: int
    turn_input_tokens: int
    turn_output_tokens: int
    turn_start: int  # index in messages where this turn began (evidence for evals)
    citations: list[dict[str, str]]
    cited: int  # how many citations were already streamed
    tools_used: list[str]
    cards: dict[str, Any]  # widget cards gathered this turn: products / orders / confirm
    cart_changed: bool
    handoff: bool
    verifier_blocks: int  # sentences replaced by the price/stock verifier this turn
    stop: str  # "" | "unavailable" | "budget" | "thread_budget" | "safety"


def to_dict(message: Message) -> MessageDict:
    return {
        "role": message.role,
        "content": message.content,
        "tool_calls": [
            {"id": c.id, "name": c.name, "arguments": c.arguments, "meta": c.provider_meta}
            for c in message.tool_calls
        ],
        "tool_call_id": message.tool_call_id,
        "tool_name": message.tool_name,
    }


def from_dict(data: MessageDict) -> Message:
    calls = tuple(
        ToolCall(c["id"], c["name"], c["arguments"], c.get("meta") or {})
        for c in data.get("tool_calls") or []
    )
    return Message(
        role=data["role"],
        content=data.get("content", ""),
        tool_calls=calls,
        tool_call_id=data.get("tool_call_id", ""),
        tool_name=data.get("tool_name", ""),
    )


def history(messages: list[MessageDict], limit: int) -> tuple[Message, ...]:
    """The last `limit` messages, starting at a user message so tool results never lose
    the tool call they answer."""
    window = messages[-limit:]
    while window and window[0]["role"] != "user":
        window = window[1:]
    return tuple(from_dict(m) for m in window)
