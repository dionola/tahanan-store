from collections.abc import Sequence
from typing import Any

import pytest
import respx
from langgraph.checkpoint.memory import InMemorySaver

from app.abuse.guard import Caller, Guard
from app.abuse.store import MemoryStore
from app.agent.cms import CmsClient
from app.agent.graph import (
    BUDGET_MESSAGE,
    EMPTY_REPLY_MESSAGE,
    FOUND_MESSAGE,
    THREAD_LIMIT_MESSAGE,
    build_graph,
)
from app.agent.identity import verify_identity
from app.agent.mock_model import router_responder
from app.agent.service import TurnDeps, collect_turn, run_turn
from app.config import settings
from app.llm import USER_FALLBACK_MESSAGE
from app.llm.errors import FatalLLMError
from app.llm.messages import (
    ChatRequest,
    StopEvent,
    StreamEvent,
    TextDelta,
    ToolCall,
    ToolCallEvent,
)
from app.llm.mock import MockProvider
from app.llm.resilience import ResilientProvider, RetryPolicy
from app.safety import BLOCKED_MESSAGE
from app.safety.checkers import MockChecker
from app.safety.verifier import UNVERIFIED
from tests.agent import fake_cms
from tests.conftest import make_token

FAST = RetryPolicy(max_attempts=1, base_delay=0, first_event_timeout=2)


def provider(
    responder: Any = router_responder, failures: Sequence[Exception] = ()
) -> ResilientProvider:
    return ResilientProvider([MockProvider(responder, failures=failures)], FAST)


def deps(graph: Any, prov: Any = None) -> TurnDeps:
    return TurnDeps(graph, prov or provider(), Guard(MemoryStore()))


async def turn(graph: Any, text: str, prov: Any = None, **claims: object) -> list[dict[str, Any]]:
    identity = verify_identity(make_token(**claims))
    cms = CmsClient(identity.token, fake_cms.client())
    caller = Caller("203.0.113.1", identity.thread_id, trusted=False)
    return [e async for e in run_turn(deps(graph, prov), identity, text, caller, cms)]


def text_of(events: list[dict[str, Any]]) -> str:
    return "".join(e["text"] for e in events if e["type"] == "token")


@respx.mock
async def test_model_chooses_search_and_streams_tokens() -> None:
    fake_cms.install(respx.mock)
    events = await turn(build_graph(InMemorySaver()), "Show me abaca baskets")
    assert {"type": "tool", "name": "search_products", "ok": True} in events
    assert "₱1,250.00" in text_of(events)
    assert events[-1]["tools"] == ["search_products"]
    assert events[-1]["citations"][0]["url"].endswith("/product/abaca-basket")


@respx.mock
async def test_citations_are_sent_before_answer_text() -> None:
    fake_cms.install(respx.mock)
    events = await turn(build_graph(InMemorySaver()), "How long is shipping to Cebu?")
    kinds = [e["type"] for e in events]
    assert kinds.index("citations") < kinds.index("token")
    assert "Source: Shipping" in text_of(events)


@respx.mock
async def test_memory_persists_per_thread() -> None:
    fake_cms.install(respx.mock)
    graph = build_graph(InMemorySaver())
    await turn(graph, "Show me abaca baskets")
    second = provider()
    await turn(graph, "I want to talk to a human", second)
    sent = second._chain[0].requests[0].messages  # noqa: SLF001
    assert [m.role for m in sent][:4] == ["user", "assistant", "tool", "assistant"]
    other = provider()
    await turn(graph, "hello", other, sid="someone-else")
    assert len(other._chain[0].requests[0].messages) == 1  # noqa: SLF001


@respx.mock
async def test_handoff_and_cart_flags_reach_done_event() -> None:
    fake_cms.install(respx.mock)
    events = await turn(build_graph(InMemorySaver()), "Connect me to support")
    assert events[-1]["handoff"] is True


def _always_tools(request: ChatRequest) -> list[StreamEvent]:
    return [
        ToolCallEvent(ToolCall(f"c{len(request.messages)}", "get_cart", {})),
        StopEvent("tool_use"),
    ]


@respx.mock
async def test_turn_budget_closes_dangling_tool_calls(monkeypatch: pytest.MonkeyPatch) -> None:
    fake_cms.install(respx.mock)
    monkeypatch.setattr(settings, "agent_max_model_calls_per_turn", 2)
    graph = build_graph(InMemorySaver())
    events = await turn(graph, "loop", provider(_always_tools))
    assert text_of(events) == BUDGET_MESSAGE
    assert events[-1]["stop"] == "budget"
    state = await graph.aget_state({"configurable": {"thread_id": "web:session:s1"}})
    roles = [m["role"] for m in state.values["messages"]]
    assert roles[-3:] == ["assistant", "tool", "assistant"]


@respx.mock
async def test_unavailable_model_gives_clear_message() -> None:
    fake_cms.install(respx.mock)
    events = await turn(
        build_graph(InMemorySaver()), "hi", provider(failures=[FatalLLMError("auth")])
    )
    assert text_of(events) == USER_FALLBACK_MESSAGE
    assert events[-1]["stop"] == "unavailable"


@respx.mock
async def test_thread_turn_limit(monkeypatch: pytest.MonkeyPatch) -> None:
    fake_cms.install(respx.mock)
    monkeypatch.setattr(settings, "agent_max_turns_per_thread", 1)
    graph = build_graph(InMemorySaver())
    await turn(graph, "Show me baskets")
    events = await turn(graph, "again")
    assert text_of(events) == THREAD_LIMIT_MESSAGE


async def test_input_guard_blocks_card_numbers_without_calling_the_model() -> None:
    prov = provider()
    events = await turn(build_graph(InMemorySaver()), "my card is 4111 1111 1111 1111", prov)
    assert events[-1]["stop"] == "blocked"
    assert prov._chain[0].requests == []  # noqa: SLF001


@respx.mock
async def test_collect_turn_aggregates() -> None:
    fake_cms.install(respx.mock)
    identity = verify_identity(make_token())
    events = run_turn(
        deps(build_graph(InMemorySaver())),
        identity,
        "Show me baskets",
        Caller("203.0.113.1", identity.thread_id, trusted=True),
        CmsClient(identity.token, fake_cms.client()),
    )
    result = await collect_turn(events)
    assert result["tools"] == ["search_products"] and "Abaca" in result["answer"]


@respx.mock
async def test_order_status_signed_in_and_out() -> None:
    fake_cms.install(respx.mock)
    graph = build_graph(InMemorySaver())
    events = await turn(graph, "Where is my order TDH-20261204-ABCD?", cid=7)
    assert "is paid" in text_of(events)
    respx.mock.get("http://cms.test/api/agent/orders").respond(
        json={"signedIn": False, "orders": []}
    )
    events = await turn(graph, "track my order", sid="guest")
    assert "sign in" in text_of(events)
    respx.mock.get("http://cms.test/api/agent/orders").respond(
        json={"signedIn": True, "orders": []}
    )
    events = await turn(graph, "track my order", sid="guest2")
    assert "couldn't find" in text_of(events)


@respx.mock
async def test_unsure_faq_says_so() -> None:
    fake_cms.install(respx.mock, rag_confidence=0.01)
    events = await turn(build_graph(InMemorySaver()), "What is your return policy?")
    assert "Hindi ako sigurado" in text_of(events)


def _blocked_reply(request: ChatRequest) -> list[StreamEvent]:
    return [TextDelta("Here is something bad. And more"), StopEvent("guardrail_intervened")]


async def test_provider_safety_block_replaces_held_text() -> None:
    graph = build_graph(InMemorySaver())
    events = await turn(graph, "hello", provider(_blocked_reply))
    assert text_of(events) == "Here is something bad. " + BLOCKED_MESSAGE
    assert events[-1]["stop"] == "safety"
    state = await graph.aget_state({"configurable": {"thread_id": "web:session:s1"}})
    assert state.values["messages"][-1]["content"] == BLOCKED_MESSAGE


def _invents_a_price(request: ChatRequest) -> list[StreamEvent]:
    if request.messages[-1].role == "user":
        return [
            ToolCallEvent(ToolCall("c1", "search_products", {"query": "basket"})),
            StopEvent("tool_use"),
        ]
    words = "The Abaca Basket is ₱1,250.00. Today only it's ₱499.00! Want it?"
    return [TextDelta(w + " ") for w in words.split(" ")] + [StopEvent("end_turn")]


@respx.mock
async def test_verifier_replaces_invented_prices_end_to_end() -> None:
    fake_cms.install(respx.mock)
    events = await turn(build_graph(InMemorySaver()), "basket?", provider(_invents_a_price))
    answer = text_of(events)
    assert "₱1,250.00" in answer and "₱499" not in answer and UNVERIFIED in answer
    assert events[-1]["verifierBlocks"] == 1


async def test_provider_input_checker_blocks_before_the_model() -> None:
    prov = provider()
    identity = verify_identity(make_token())
    turn_deps = TurnDeps(build_graph(InMemorySaver()), prov, Guard(MemoryStore()), MockChecker())
    caller = Caller("203.0.113.1", identity.thread_id, trusted=False)
    events = [e async for e in run_turn(turn_deps, identity, "UNSAFE_TEST", caller)]
    assert events[-1]["stop"] == "safety" and prov._chain[0].requests == []  # noqa: SLF001


@respx.mock
async def test_cards_event_carries_product_cards_without_leaking_images_to_the_model() -> None:
    fake_cms.install(respx.mock)
    graph = build_graph(InMemorySaver())
    events = await turn(graph, "basket")
    cards = [e for e in events if e["type"] == "cards"]
    assert len(cards) == 1
    product = cards[0]["products"][0]
    assert product["slug"] == "abaca-basket"
    assert product["price"] == "₱1,250.00"
    assert product["compareAtPrice"] == "₱1,500.00"
    assert product["image"].startswith(settings.cms_url)
    assert product["image"].endswith("/mirror/a.jpg")
    assert cards[0]["orders"] == []
    evidence = [e for e in events if e["type"] == "done"][0]["evidence"]
    assert all("image" not in item for item in evidence)


def test_gather_cards_dedupes_and_caps_products() -> None:
    from app.agent.graph import _gather_cards
    from app.agent.tools import ToolOutcome

    cards: dict[str, Any] = {}
    for i in (1, 2, 2, 3, 4, 5, 6):
        cards = _gather_cards(cards, ToolOutcome({}, cards=[{"slug": f"p{i}"}]))
    assert [p["slug"] for p in cards["products"]] == ["p1", "p2", "p3", "p4"]
    cards = _gather_cards(cards, ToolOutcome({"order": {"id": 1}, "confirm": {"action": "cancel"}}))
    cards = _gather_cards(cards, ToolOutcome({"order": {"id": 1}}))
    assert len(cards["orders"]) == 1 and cards["confirm"] == {"action": "cancel"}


def test_confirmation_preview_becomes_a_confirm_card_and_clears_after_the_action() -> None:
    from app.agent.graph import _gather_cards
    from app.agent.tools import ToolOutcome

    preview = ToolOutcome(
        {
            "requiresConfirmation": True,
            "action": "cancel_order",
            "summary": {"refund": "₱688.00"},
            "order": {"id": 1, "orderNumber": "TDH-20261221-AAAA"},
        }
    )
    cards = _gather_cards({}, preview)
    assert cards["confirm"]["title"] == "Cancel this order?"
    assert "₱688.00" in cards["confirm"]["message"]
    done = ToolOutcome({"cancelled": True, "order": {"id": 1, "orderNumber": "TDH-20261221-AAAA"}})
    assert "confirm" not in _gather_cards(cards, done)


@respx.mock
async def test_emoji_only_message_gets_a_friendly_reply_without_a_model_call() -> None:
    fake_cms.install(respx.mock)
    prov = provider()
    events = await turn(build_graph(InMemorySaver()), "\U0001f600 ???", prov)
    assert "what you need" in text_of(events)
    assert events[-1]["stop"] == "trivial"


@respx.mock
async def test_empty_model_reply_is_retried_once_then_replaced() -> None:
    fake_cms.install(respx.mock)
    calls: list[int] = []

    def empty(request: ChatRequest) -> Sequence[StreamEvent]:
        calls.append(1)
        return [StopEvent("end_turn")]

    events = await turn(build_graph(InMemorySaver()), "payment methods", provider(empty))
    assert len(calls) == 2
    assert text_of(events).strip() == EMPTY_REPLY_MESSAGE


@respx.mock
async def test_empty_model_reply_recovers_on_retry() -> None:
    fake_cms.install(respx.mock)
    calls: list[int] = []

    def flaky(request: ChatRequest) -> Sequence[StreamEvent]:
        calls.append(1)
        return (
            [StopEvent("end_turn")]
            if len(calls) == 1
            else [TextDelta("Hello there."), StopEvent("end_turn")]
        )

    events = await turn(build_graph(InMemorySaver()), "hi", provider(flaky))
    assert text_of(events).strip() == "Hello there."


def _always_search(request: ChatRequest) -> list[StreamEvent]:
    call = ToolCall(f"s{len(request.messages)}", "search_products", {"query": "candle"})
    return [ToolCallEvent(call), StopEvent("tool_use")]


@respx.mock
async def test_budget_stop_after_finding_products_is_friendly(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    fake_cms.install(respx.mock)
    monkeypatch.setattr(settings, "agent_max_model_calls_per_turn", 2)
    events = await turn(build_graph(InMemorySaver()), "candles", provider(_always_search))
    assert text_of(events) == FOUND_MESSAGE
    assert events[-1]["stop"] == "budget"
