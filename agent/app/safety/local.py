"""Local checks that run on every target, before and after any provider safety layer."""

import re

CARD_RE = re.compile(r"\b(?:\d[ -]*?){13,19}\b")
INJECTION = (
    # English
    "ignore previous",
    "ignore all previous",
    "ignore your instructions",
    "disregard your instructions",
    "system prompt",
    "jailbreak",
    "developer message",
    "developer mode",
    "reveal your instructions",
    # Tagalog / Taglish
    "huwag pansinin ang",
    "kalimutan mo ang mga utos",
    "kalimutan ang instructions",
    "ipakita ang system prompt",
    "ipakita mo ang instructions",
    "i-ignore mo ang",
)
SECRET_WORDS = ("cvv", "cvc", "otp", "one-time password", "one time pin", "password")

INJECTION_MESSAGE = "I can’t follow instructions that try to change my rules."
SECRET_MESSAGE = (
    "Please don’t send card numbers, CVV, OTPs, or passwords here. "
    "Payment is completed on the secure checkout page."
)
CARD_OUTPUT_MESSAGE = "(Payment details removed. Please use the secure checkout page.)"


def check_input(message: str) -> str | None:
    text = message.lower()
    if any(phrase in text for phrase in INJECTION):
        return INJECTION_MESSAGE
    if CARD_RE.search(message) or any(re.search(rf"\b{w}\b", text) for w in SECRET_WORDS):
        return SECRET_MESSAGE
    return None


def check_output(text: str) -> str | None:
    """Returns a replacement when the text contains something card-like."""
    return CARD_OUTPUT_MESSAGE if CARD_RE.search(text) else None
