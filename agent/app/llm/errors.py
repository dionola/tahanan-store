class LLMError(Exception):
    """Base class for provider failures."""


class RetryableLLMError(LLMError):
    """Throttling, timeouts, 5xx: worth retrying or falling back."""


class FatalLLMError(LLMError):
    """Bad request, auth, validation: retrying won't help."""


class LLMUnavailableError(LLMError):
    """Every provider in the chain failed. Callers show USER_FALLBACK_MESSAGE."""


USER_FALLBACK_MESSAGE = (
    "Sorry, the assistant is unavailable right now. Please try again in a minute, "
    "or ask to talk to a person from our team."
)
