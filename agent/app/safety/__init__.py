"""Safety: local card/OTP/injection checks, a provider input checker, provider output
filters (stop reasons below), and the price/stock verifier."""

# Stop reasons that mean the provider's own safety layer blocked the reply.
BLOCKED_STOP_REASONS = frozenset(
    {
        "guardrail_intervened",  # Bedrock Guardrails
        "content_filtered",  # Bedrock model-side filter
        "content_filter",  # Azure OpenAI / OpenAI
        "safety",  # Vertex / Gemini
        "prohibited_content",
        "blocklist",
        "spii",
    }
)

BLOCKED_MESSAGE = (
    "Sorry, I can't help with that. I can help you find products, check orders or answer "
    "shop questions."
)
