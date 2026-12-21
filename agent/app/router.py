import re

Intent = str

HANDOFF_WORDS = (
    "human",
    "agent",
    "representative",
    "tao",
    "kausap",
    "manager",
    "support",
)
ORDER_WORDS = (
    "order",
    "track",
    "tracking",
    "delivery status",
    "nasaan",
    "saan na",
    "cancel",
    "refund",
    "receipt",
)
FAQ_WORDS = (
    "shipping",
    "deliver",
    "delivery",
    "return",
    "refund",
    "payment",
    "gcash",
    "maya",
    "cod",
    "warranty",
    "policy",
    "privacy",
    "how long",
    "how much is shipping",
    "ship",
    "padala",
    "bayad",
)


def classify(message: str) -> Intent:
    text = message.lower().strip()
    if any(word in text for word in HANDOFF_WORDS):
        return "handoff"
    if any(word in text for word in ORDER_WORDS):
        return "order_status"
    if any(word in text for word in FAQ_WORDS):
        return "faq"
    return "browse"


def extract_order_number(message: str) -> str | None:
    match = re.search(r"TDH-\d{8}-[A-Z0-9]{4}", message.upper())
    return match.group(0) if match else None
