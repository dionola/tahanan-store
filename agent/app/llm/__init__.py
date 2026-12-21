"""Provider-neutral LLM layer: Bedrock, Azure OpenAI, Vertex AI, OpenAI, and a test mock."""

from app.llm.base import ChatProvider, collect
from app.llm.errors import USER_FALLBACK_MESSAGE, LLMError, LLMUnavailableError
from app.llm.factory import build_provider, default_provider
from app.llm.messages import ChatRequest, ChatResult, Message, ToolCall, ToolSpec

__all__ = [
    "USER_FALLBACK_MESSAGE",
    "ChatProvider",
    "ChatRequest",
    "ChatResult",
    "LLMError",
    "LLMUnavailableError",
    "Message",
    "ToolCall",
    "ToolSpec",
    "build_provider",
    "collect",
    "default_provider",
]
