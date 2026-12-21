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
from app.router import classify, extract_order_number


def _call(name: str, arguments: dict[str, Any]) -> list[StreamEvent]:
    call = ToolCall(f"mock-{name}", name, arguments)
    return [ToolCallEvent(call), UsageEvent(Usage(100, 10)), StopEvent("tool_use")]


def _choose_tool(text: str) -> list[StreamEvent]:
    intent = classify(text)
    if intent == "handoff":
        return _call("handoff_to_human", {"reason": "customer asked for a person"})
    if intent == "order_status":
        number = extract_order_number(text)
        return _call("get_order_status", {"order_number": number} if number else {})
    if intent == "faq":
        return _call("answer_faq", {"question": text})
    return _call("search_products", {"query": text})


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
    return f"{str(first.get('text', ''))[:300]} (Source: {first.get('title')})"


def _orders(data: dict[str, Any]) -> str:
    if not data.get("signedIn"):
        return "Please sign in, or use the link in your confirmation email."
    orders = data.get("orders") or []
    if not orders:
        return "I couldn't find that order."
    return f"Order {orders[0]['orderNumber']} is {orders[0]['status']}."


def _handoff(data: dict[str, Any]) -> str:
    return "I'm connecting you to a person from our team."


def _done(data: dict[str, Any]) -> str:
    return "Done."


SUMMARIES: dict[str, Callable[[dict[str, Any]], str]] = {
    "search_products": _products,
    "answer_faq": _faq,
    "get_order_status": _orders,
    "handoff_to_human": _handoff,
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
    return _choose_tool(last.content)
