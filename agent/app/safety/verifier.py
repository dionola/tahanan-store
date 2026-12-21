"""Output verifier: every peso amount and stock count in an answer must appear in the tool
results (or the shopper's own words) the model was given this call. Text is released one
sentence at a time, so a sentence with an unconfirmed figure is replaced before anyone sees it.
"""

import json
import re
from collections.abc import Iterable, Iterator
from dataclasses import dataclass, field
from typing import Any

from app.llm import Message
from app.safety.local import check_output

MONEY_RE = re.compile(
    r"(?:₱|\bPHP\s?|\bPhp\s?|\bP(?=\d))\s?(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?"
    r"|(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?\s?(?:pesos?|piso)\b",
    re.IGNORECASE,
)
STOCK_RE = re.compile(
    r"\b(?:only\s+|just\s+|may\s+)?(\d+)\s*(?:pcs\.?|pieces?|piraso|units?|items?)?\s*"
    r"(?:left|in stock|available|remaining|natitira|na lang|pa)\b",
    re.IGNORECASE,
)
NUMBER_RE = re.compile(r"\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?")
STOCK_KEYS = {"available", "stock", "quantity", "count"}
SENTENCE_END = re.compile(r"(?<=[.!?\n])\s+")
UNVERIFIED = "(I couldn't confirm that figure, so please check the product page.)"


def _centavos(whole: str, cents: str | None) -> int:
    return int(whole.replace(",", "")) * 100 + int((cents or "0").ljust(2, "0"))


def money_in(text: str) -> set[int]:
    found = set()
    for match in MONEY_RE.finditer(text):
        whole, cents = (match.group(1), match.group(2)) if match.group(1) else match.group(3, 4)
        found.add(_centavos(whole, cents))
    return found


def stock_in(text: str) -> set[int]:
    # Prices first: "₱2,848.00 in stock" does not say there are 0 in stock.
    return {int(m.group(1)) for m in STOCK_RE.finditer(MONEY_RE.sub("#", text))}


def _leaves(value: Any, key: str = "") -> Iterator[tuple[str, Any]]:
    """Every scalar in a JSON value, with the key it sits under."""
    if isinstance(value, dict):
        for k, v in value.items():
            yield from _leaves(v, k)
    elif isinstance(value, list):
        for item in value:
            yield from _leaves(item, key)
    else:
        yield key, value


def _is_number(value: Any) -> bool:
    return isinstance(value, int | float) and not isinstance(value, bool)


def _collect(data: Any, money: set[int], stock: set[int]) -> None:
    for key, value in _leaves(data):
        if isinstance(value, str):
            money.update(money_in(value))
        elif _is_number(value) and key.endswith("Centavos"):
            money.add(int(value))
        elif _is_number(value) and key in STOCK_KEYS:
            stock.add(int(value))


def _tool_figures(content: str, money: set[int], stock: set[int]) -> None:
    try:
        _collect(json.loads(content), money, stock)
    except ValueError:
        money.update(money_in(content))


def _user_figures(content: str, money: set[int], stock: set[int]) -> None:
    """Shoppers' own figures ("under 1000", "2 pieces") may be repeated back."""
    for number in NUMBER_RE.findall(content):
        whole, _, cents = number.partition(".")
        money.add(_centavos(whole, cents[:2] or None))
        stock.add(int(float(number.replace(",", ""))))


@dataclass
class Verifier:
    money: set[int] = field(default_factory=set)
    stock: set[int] = field(default_factory=set)
    blocked: int = 0

    @classmethod
    def from_messages(cls, messages: Iterable[Message]) -> "Verifier":
        verifier = cls()
        for message in messages:
            if message.role == "tool":
                _tool_figures(message.content, verifier.money, verifier.stock)
            elif message.role == "user":
                _user_figures(message.content, verifier.money, verifier.stock)
        return verifier

    def check(self, sentence: str) -> str:
        """The sentence itself, or a replacement if a figure isn't backed by a tool result."""
        if card := check_output(sentence):
            self.blocked += 1
            return card
        if money_in(sentence) - self.money or stock_in(sentence) - self.stock:
            self.blocked += 1
            return UNVERIFIED + _trailing_space(sentence)
        return sentence


def _trailing_space(sentence: str) -> str:
    return sentence[len(sentence.rstrip()) :]


class SentenceGate:
    """Buffers streamed text and releases whole sentences after verification."""

    def __init__(self, verifier: Verifier) -> None:
        self._verifier = verifier
        self._buffer = ""
        self.released = ""

    def _release(self, text: str) -> str:
        checked = self._verifier.check(text)
        self.released += checked
        return checked

    def feed(self, text: str) -> list[str]:
        self._buffer += text
        parts = SENTENCE_END.split(self._buffer)
        if len(parts) == 1:
            return []
        out = []
        consumed = 0
        for match in SENTENCE_END.finditer(self._buffer):
            out.append(self._release(self._buffer[consumed : match.end()]))
            consumed = match.end()
        self._buffer = self._buffer[consumed:]
        return out

    def flush(self) -> str:
        rest, self._buffer = self._buffer, ""
        return self._release(rest) if rest else ""

    def discard(self) -> None:
        self._buffer = ""
