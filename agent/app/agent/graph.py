"""LangGraph loop: start_turn → model ⇄ tools → END, with per-turn and per-thread budgets.

Tokens stream live through LangGraph's custom stream writer:
  {"type": "citations", ...} before answer text, {"type": "token", "text": ...},
  {"type": "tool", "name": ..., "ok": ...}.
"""

from dataclasses import dataclass, field
from typing import Any

from langgraph.checkpoint.base import BaseCheckpointSaver
from langgraph.graph import END, START, StateGraph
from langgraph.graph.state import CompiledStateGraph
from langgraph.runtime import Runtime

from app.abuse.guard import Guard
from app.agent.cms import CmsClient
from app.agent.prompts import SYSTEM_PROMPT
from app.agent.state import AgentState, MessageDict, from_dict, history, to_dict
from app.agent.tools import TOOL_SPECS, ToolOutcome, outcome_json, run_tool
from app.config import settings
from app.llm import USER_FALLBACK_MESSAGE, ChatProvider, ChatRequest, LLMError, Message
from app.llm.base import apply_event
from app.llm.messages import ChatResult, TextDelta, ToolCall
from app.observability.setup import report_error
from app.observability.tracing import NoopSpan, Span, child_span
from app.safety import BLOCKED_MESSAGE, BLOCKED_STOP_REASONS
from app.safety.verifier import SentenceGate, Verifier

BUDGET_MESSAGE = (
    "Sorry, that took more steps than I'm allowed. Could you ask again more simply, "
    "or should I connect you to a person?"
)
EMPTY_REPLY_MESSAGE = (
    "Sorry, I couldn't put an answer together just now. Could you try asking again, "
    "or would you like me to connect you to a person?"
)
FOUND_MESSAGE = "Here are the closest matches I found. Tell me if you'd like something different."
THREAD_LIMIT_MESSAGE = (
    "This conversation has reached its limit. Please start a new chat, or ask for a person."
)


@dataclass
class TurnContext:
    provider: ChatProvider
    cms: CmsClient
    guard: Guard | None = None
    span: Span = field(default_factory=NoopSpan)


def _emit(runtime: Runtime[TurnContext], event: dict[str, Any]) -> None:
    runtime.stream_writer(event)


def _say(runtime: Runtime[TurnContext], text: str) -> MessageDict:
    _emit(runtime, {"type": "token", "text": text})
    return to_dict(Message("assistant", text))


async def start_turn(state: AgentState, runtime: Runtime[TurnContext]) -> dict[str, Any]:
    turns = state.get("turns", 0) + 1
    reset: dict[str, Any] = {
        "turns": turns,
        "model_calls": 0,
        "turn_tokens": 0,
        "turn_input_tokens": 0,
        "turn_output_tokens": 0,
        "turn_start": len(state.get("messages", [])) - 1,
        "citations": [],
        "cited": 0,
        "tools_used": [],
        "cart_changed": False,
        "cards": {},
        "handoff": False,
        "verifier_blocks": 0,
        "stop": "",
    }
    if turns > settings.agent_max_turns_per_thread:
        reset |= {"stop": "thread_budget", "messages": [_say(runtime, THREAD_LIMIT_MESSAGE)]}
    return reset


def _emit_new_citations(state: AgentState, runtime: Runtime[TurnContext]) -> int:
    citations = state.get("citations", [])
    if len(citations) > state.get("cited", 0):
        _emit(runtime, {"type": "citations", "citations": citations})
    return len(citations)


def _finish(runtime: Runtime[TurnContext], result: ChatResult, gate: SentenceGate) -> None:
    """Blocked by the provider's safety layer → drop held text; otherwise release the rest."""
    if result.stop_reason in BLOCKED_STOP_REASONS:
        gate.discard()
        _emit(runtime, {"type": "token", "text": BLOCKED_MESSAGE})
        result.text, result.tool_calls = BLOCKED_MESSAGE, []
        return
    if rest := gate.flush():
        _emit(runtime, {"type": "token", "text": rest})
    result.text = gate.released


async def _stream_model(
    runtime: Runtime[TurnContext], request: ChatRequest, verifier: Verifier
) -> ChatResult:
    """Stream the reply through the sentence gate: only verified sentences reach the shopper,
    and only verified text is stored in memory."""
    result = ChatResult()
    gate = SentenceGate(verifier)
    async for event in runtime.context.provider.stream(request):
        apply_event(result, event)
        if isinstance(event, TextDelta):
            for chunk in gate.feed(event.text):
                _emit(runtime, {"type": "token", "text": chunk})
    _finish(runtime, result, gate)
    return result


async def _traced_model_call(
    runtime: Runtime[TurnContext], request: ChatRequest, verifier: Verifier
) -> ChatResult:
    provider = runtime.context.provider
    with child_span(
        runtime.context.span,
        "model",
        "generation",
        model=f"{provider.name}:{provider.model}",
        input=[to_dict(m) for m in request.messages],
    ) as generation:
        result = await _stream_model(runtime, request, verifier)
        generation.update(
            output=result.text,
            usage_details={
                "input": result.usage.input_tokens,
                "output": result.usage.output_tokens,
            },
            metadata={
                "stop_reason": result.stop_reason,
                "tool_calls": [c.name for c in result.tool_calls],
                "verifier_blocks": verifier.blocked,
            },
        )
    return result


def _is_empty(result: ChatResult) -> bool:
    blocked = result.stop_reason in BLOCKED_STOP_REASONS
    return not blocked and not result.text.strip() and not result.tool_calls


async def _model_reply(
    runtime: Runtime[TurnContext], request: ChatRequest, verifier: Verifier
) -> ChatResult:
    """An empty model reply (seen rarely) is retried once, then replaced by a helpful message,
    so the shopper never sees a blank bubble."""
    result = await _traced_model_call(runtime, request, verifier)
    if _is_empty(result):
        result = await _traced_model_call(runtime, request, verifier)
    if _is_empty(result):
        _emit(runtime, {"type": "token", "text": EMPTY_REPLY_MESSAGE})
        result.text = EMPTY_REPLY_MESSAGE
    return result


async def call_model(state: AgentState, runtime: Runtime[TurnContext]) -> dict[str, Any]:
    cited = _emit_new_citations(state, runtime)
    request = ChatRequest(
        system=SYSTEM_PROMPT,
        messages=history(state["messages"], settings.agent_history_messages),
        tools=TOOL_SPECS,
    )
    verifier = Verifier.from_messages(request.messages)
    try:
        result = await _model_reply(runtime, request, verifier)
    except LLMError as error:
        report_error(error, runtime.context.span.trace_id)
        return {
            "stop": "unavailable",
            "cited": cited,
            "messages": [_say(runtime, USER_FALLBACK_MESSAGE)],
        }
    if runtime.context.guard:
        await runtime.context.guard.record("chat", result.usage)
    reply = Message("assistant", result.text, tool_calls=tuple(result.tool_calls))
    tokens = result.usage.input_tokens + result.usage.output_tokens
    blocked = result.stop_reason in BLOCKED_STOP_REASONS
    return {
        "messages": [to_dict(reply)],
        "model_calls": state.get("model_calls", 0) + 1,
        "turn_tokens": state.get("turn_tokens", 0) + tokens,
        "turn_input_tokens": state.get("turn_input_tokens", 0) + result.usage.input_tokens,
        "turn_output_tokens": state.get("turn_output_tokens", 0) + result.usage.output_tokens,
        "verifier_blocks": state.get("verifier_blocks", 0) + verifier.blocked,
        "cited": cited,
        **({"stop": "safety"} if blocked else {}),
    }


def _merge_citations(
    current: list[dict[str, str]], new: list[dict[str, str]]
) -> list[dict[str, str]]:
    seen = {c["url"] for c in current}
    return current + [c for c in new if c["url"] and c["url"] not in seen]


def _tool_message(call_id: str, name: str, outcome: ToolOutcome) -> MessageDict:
    return to_dict(Message("tool", outcome_json(outcome), tool_call_id=call_id, tool_name=name))


async def _traced_tool(runtime: Runtime[TurnContext], call: ToolCall) -> ToolOutcome:
    with child_span(runtime.context.span, call.name, "tool", input=call.arguments) as traced:
        outcome = await run_tool(call, runtime.context.cms)
        failed = "error" in outcome.data
        traced.update(output=outcome.data, level="WARNING" if failed else "DEFAULT")
    return outcome


MAX_PRODUCT_CARDS = 4


def _merge_unique(
    items: list[dict[str, Any]], new: list[Any], keys: tuple[str, ...], cap: int
) -> list[dict[str, Any]]:
    merged = list(items)
    for item in new:
        if not isinstance(item, dict) or len(merged) >= cap:
            continue
        key = next((item[k] for k in keys if item.get(k) is not None), None)
        if key is not None and all(
            key != next((m[k] for k in keys if m.get(k) is not None), None) for m in merged
        ):
            merged.append(item)
    return merged


def _confirm_card(data: dict[str, Any]) -> dict[str, Any]:
    """Confirmation request built from a tool's two-step preview (never from model text)."""
    action = str(data.get("action", ""))
    raw_summary = data.get("summary")
    summary: dict[str, Any] = raw_summary if isinstance(raw_summary, dict) else {}
    if action == "cancel_order":
        refund = str(summary.get("refund") or "").rstrip(". ")
        message = "This will cancel the order." + (f" Refund: {refund}." if refund else "")
        return {"action": action, "title": "Cancel this order?", "message": message}
    if action == "change_shipping_address":
        return {
            "action": action,
            "title": "Change the delivery address?",
            "message": f"New address: {summary.get('to', '')}",
        }
    return {"action": action, "title": "Please confirm", "message": str(data.get("message", ""))}


def _gather_cards(cards: dict[str, Any], outcome: ToolOutcome) -> dict[str, Any]:
    """Fold one tool outcome into the turn's widget cards (products de-duplicated by slug and
    capped; orders by id; the latest confirmation request wins)."""
    if "error" in outcome.data:
        return cards
    orders = [outcome.data.get("order"), *(outcome.data.get("orders") or [])]
    confirm = (
        outcome.data.get("confirm") or outcome.data.get("confirmation") or cards.get("confirm")
    )
    if outcome.data.get("requiresConfirmation"):
        confirm = _confirm_card(outcome.data)
    elif outcome.data.get("changed") or outcome.data.get("cancelled"):
        confirm = None  # the action was performed: nothing left to confirm
    gathered: dict[str, Any] = {
        "products": _merge_unique(
            cards.get("products", []), outcome.cards, ("slug",), MAX_PRODUCT_CARDS
        ),
        "orders": _merge_unique(cards.get("orders", []), orders, ("id", "orderNumber"), 20),
    }
    if isinstance(confirm, dict):
        gathered["confirm"] = confirm
    return gathered


async def run_tools(state: AgentState, runtime: Runtime[TurnContext]) -> dict[str, Any]:
    calls = from_dict(state["messages"][-1]).tool_calls
    updates: dict[str, Any] = {
        "messages": [],
        "citations": list(state.get("citations", [])),
        "tools_used": list(state.get("tools_used", [])),
        "cart_changed": state.get("cart_changed", False),
        "handoff": state.get("handoff", False),
        "cards": state.get("cards") or {},
    }
    for call in calls:
        outcome = await _traced_tool(runtime, call)
        _emit(runtime, {"type": "tool", "name": call.name, "ok": "error" not in outcome.data})
        updates["messages"].append(_tool_message(call.id, call.name, outcome))
        updates["citations"] = _merge_citations(updates["citations"], outcome.citations)
        updates["tools_used"].append(call.name)
        updates["cart_changed"] |= outcome.cart_changed
        updates["handoff"] |= outcome.handoff
        updates["cards"] = _gather_cards(updates["cards"], outcome)
    cards = updates["cards"]
    if cards.get("products") or cards.get("orders") or cards.get("confirm"):
        _emit(runtime, {"type": "cards", **cards})
    return updates


async def over_budget(state: AgentState, runtime: Runtime[TurnContext]) -> dict[str, Any]:
    """Answer the dangling tool calls (providers reject unanswered ones next turn), then stop."""
    calls = from_dict(state["messages"][-1]).tool_calls
    skipped = ToolOutcome({"error": "skipped: turn budget reached"})
    closing = [_tool_message(c.id, c.name, skipped) for c in calls]
    found = bool((state.get("cards") or {}).get("products"))
    say = _say(runtime, FOUND_MESSAGE if found else BUDGET_MESSAGE)
    return {"stop": "budget", "messages": [*closing, say]}


def after_start(state: AgentState) -> str:
    return END if state.get("stop") else "model"


def after_model(state: AgentState) -> str:
    if state.get("stop") or not state["messages"][-1].get("tool_calls"):
        return END
    over_calls = state.get("model_calls", 0) >= settings.agent_max_model_calls_per_turn
    over_tokens = state.get("turn_tokens", 0) >= settings.agent_max_tokens_per_turn
    return "over_budget" if over_calls or over_tokens else "tools"


def build_graph(
    checkpointer: BaseCheckpointSaver[Any] | None,
) -> CompiledStateGraph[Any, Any, Any, Any]:
    graph = StateGraph(AgentState, context_schema=TurnContext)
    graph.add_node("start_turn", start_turn)
    graph.add_node("model", call_model)
    graph.add_node("tools", run_tools)
    graph.add_node("over_budget", over_budget)
    graph.add_edge(START, "start_turn")
    graph.add_conditional_edges("start_turn", after_start, ["model", END])
    graph.add_conditional_edges("model", after_model, ["tools", "over_budget", END])
    graph.add_edge("tools", "model")
    graph.add_edge("over_budget", END)
    return graph.compile(checkpointer=checkpointer)
