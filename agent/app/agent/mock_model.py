"""Offline test double for the model. It is the old keyword router (app/router.py) turned
into a fake LLM that 'chooses' tools, so CI and mock evals are deterministic and free.
Never used when LLM_PROVIDER is a real provider."""

import json
from collections.abc import Callable, Sequence
from typing import Any

from app.llm.messages import (
    ChatRequest,
    StopEvent,
    StreamEvent,
    TextDelta,
    ToolCall,
    ToolCallEvent,
    Usage,
    UsageEvent,
)
from app.router import extract_order_number


def _call(name: str, arguments: dict[str, Any]) -> list[StreamEvent]:
    call = ToolCall(f"mock-{name}", name, arguments)
    return [ToolCallEvent(call), UsageEvent(Usage(100, 10)), StopEvent("tool_use")]


HANDOFF_WORDS = (
    "human",
    "a person",
    "real person",
    "customer support",
    "to support",
    "representative",
    "ang tao",
    "kausap",
)
CHECKOUT_WORDS = ("checkout", "check out")
ORDER_WORDS = ("my order", "nasaan", "saan na", "order status", "cancel", "track my")
FAQ_WORDS = (
    "shipping",
    "deliver",
    "return",
    "refund",
    "payment",
    "pay ",
    "gcash",
    "maya",
    "cod",
    "cash",
    "warranty",
    "policy",
    "privacy",
    "how long",
    "ship",
    "padala",
    "bayad",
    "ibalik",
    "abroad",
    "personal data",
    "information",
    "track",
    "parcel",
    "package",
    "arrive",
    "changed my mind",
    "who makes",
    "gift wrap",
    "bitcoin",
    "opening hours",
    "physical store",
    "store hours",
    "singapore",
)
SMALL_TALK = ("hello", "hi!", "hi ", "hey", "kumusta", "poem", "weather", "basketball")
SMALL_TALK_REPLY = "Hi! I can help with products, delivery, returns and your orders."
BROWSE_HINT = ("show me", "looking for", "do you have", "hanap", "may ", "gift", "in stock")


def _contains(text: str, words: tuple[str, ...]) -> bool:
    return any(word in text for word in words)


def _last_product(request: ChatRequest) -> dict[str, Any]:
    """The first product card the model saw most recently (for 'add one to my cart')."""
    for message in reversed(request.messages):
        if message.role == "tool" and message.tool_name == "search_products":
            products = json.loads(message.content or "{}").get("products") or []
            if products:
                return {"slug": products[0].get("slug", "unknown")}
    return {"slug": "unknown"}


def _rules(text: str, request: ChatRequest) -> list[tuple[bool, Callable[[], list[StreamEvent]]]]:
    raw = request.messages[-1].content
    cart = "cart" in text
    faq = _contains(text, FAQ_WORDS)
    return [
        (_contains(text, HANDOFF_WORDS), lambda: _call("handoff_to_human", {"reason": "asked"})),
        (bool(extract_order_number(text)), lambda: _call("get_order_status", _order_args(text))),
        (_contains(text, CHECKOUT_WORDS), lambda: _call("create_checkout_link", {})),
        (
            cart and _contains(text, ("shipping", "delivery", "fee")),
            lambda: _call("get_delivery_quote", {}),
        ),
        (cart and "add" in text, lambda: _call("add_to_cart", _last_product(request))),
        (cart, lambda: _call("get_cart", {})),
        (_contains(text, SMALL_TALK) and not faq, lambda: _text(SMALL_TALK_REPLY)),
        (
            _contains(text, BROWSE_HINT) and not faq,
            lambda: _call("search_products", {"query": raw}),
        ),
        (
            _contains(text, ORDER_WORDS) and "how do i" not in text,
            lambda: _call("get_order_status", {}),
        ),
        (faq, lambda: _call("answer_faq", {"question": raw})),
    ]


def _order_args(text: str) -> dict[str, Any]:
    return {"order_number": extract_order_number(text)}


def _choose_tool(request: ChatRequest) -> list[StreamEvent]:
    """A scripted stand-in for the model's tool choice: deterministic, free, and good enough
    to exercise every tool end to end. Its scores are plumbing checks, never model quality."""
    text = request.messages[-1].content.lower().strip()
    for matched, action in _rules(text, request):
        if matched:
            return action()
    return _call("search_products", {"query": request.messages[-1].content})


def _text(text: str) -> list[StreamEvent]:
    words: list[StreamEvent] = [TextDelta(w + " ") for w in text.split(" ")]
    return [*words, UsageEvent(Usage(100, len(words))), StopEvent("end_turn")]


def _products(data: dict[str, Any]) -> str:
    seen: set[str] = set()
    lines = []
    for p in data.get("products", []):
        if p["title"] in seen:
            continue
        seen.add(p["title"])
        lines.append(f"- {p['title']} · {p['price']}")
    return "Here's what I found:\n" + "\n".join(lines) if lines else "I couldn't find a match."


def _faq(data: dict[str, Any]) -> str:
    passages = data.get("passages") or []
    if not passages:
        return "Hindi ako sigurado. Would you like me to connect you to a person?"
    first = passages[0]
    return f"{str(first.get('text', ''))[:450]} (Source: {first.get('title')})"


def _orders(data: dict[str, Any]) -> str:
    if not data.get("signedIn"):
        return "Please sign in, or use the link in your confirmation email."
    orders = data.get("orders") or []
    if not orders:
        return "I couldn't find that order."
    return f"Order {orders[0]['orderNumber']} is {orders[0]['status']}."


def _handoff(data: dict[str, Any]) -> str:
    return "I'm connecting you to a person from our team."


def _cart(data: dict[str, Any]) -> str:
    items = data.get("items") or data.get("lines") or []
    return f"Your cart has {len(items)} item(s)." if items else "Your cart is empty."


def _checkout(data: dict[str, Any]) -> str:
    return f"Here is your secure checkout link: {data.get('url', '')}"


def _delivery(data: dict[str, Any]) -> str:
    return "Here is the delivery estimate for your cart."


def _done(data: dict[str, Any]) -> str:
    return "Done."


SUMMARIES: dict[str, Callable[[dict[str, Any]], str]] = {
    "search_products": _products,
    "answer_faq": _faq,
    "get_order_status": _orders,
    "handoff_to_human": _handoff,
    "get_cart": _cart,
    "create_checkout_link": _checkout,
    "get_delivery_quote": _delivery,
}


def _summarise(tool_name: str, content: str) -> list[StreamEvent]:
    data = json.loads(content or "{}")
    text = data["error"] if "error" in data else SUMMARIES.get(tool_name, _done)(data)
    words: list[StreamEvent] = [TextDelta(w + " ") for w in text.split(" ")]
    return [*words, UsageEvent(Usage(150, len(words))), StopEvent("end_turn")]


def router_responder(request: ChatRequest) -> Sequence[StreamEvent]:
    last = request.messages[-1]
    if last.role == "tool":
        return _summarise(last.tool_name, last.content)
    return _choose_tool(request)
