"""Provider-neutral chat types. Every adapter converts to and from these."""

from dataclasses import dataclass, field
from typing import Any, Literal

Role = Literal["user", "assistant", "tool"]


@dataclass(frozen=True)
class ToolSpec:
    """A tool the model may call. `parameters` is a JSON Schema object."""

    name: str
    description: str
    parameters: dict[str, Any]


@dataclass(frozen=True)
class ToolCall:
    id: str
    name: str
    arguments: dict[str, Any]
    # Opaque provider data that must be sent back unchanged on the next turn
    # (e.g. Gemini thought signatures).
    provider_meta: dict[str, Any] = field(default_factory=dict)


@dataclass(frozen=True)
class Message:
    role: Role
    content: str = ""
    tool_calls: tuple[ToolCall, ...] = ()
    tool_call_id: str = ""  # set when role == "tool"
    tool_name: str = ""  # set when role == "tool" (Gemini needs the name)


@dataclass(frozen=True)
class Usage:
    input_tokens: int = 0
    output_tokens: int = 0
    cache_read_tokens: int = 0
    cache_write_tokens: int = 0


@dataclass(frozen=True)
class TextDelta:
    text: str


@dataclass(frozen=True)
class ToolCallEvent:
    call: ToolCall


@dataclass(frozen=True)
class UsageEvent:
    usage: Usage


@dataclass(frozen=True)
class StopEvent:
    reason: str  # "end_turn" | "tool_use" | "max_tokens" | provider-specific


StreamEvent = TextDelta | ToolCallEvent | UsageEvent | StopEvent


@dataclass(frozen=True)
class ChatRequest:
    messages: tuple[Message, ...]
    system: str = ""
    tools: tuple[ToolSpec, ...] = ()
    max_tokens: int = 800
    temperature: float = 0.2


@dataclass
class ChatResult:
    """A whole (non-streamed) reply, built by `collect()`."""

    text: str = ""
    tool_calls: list[ToolCall] = field(default_factory=list)
    usage: Usage = field(default_factory=Usage)
    stop_reason: str = ""
    provider: str = ""
    model: str = ""
