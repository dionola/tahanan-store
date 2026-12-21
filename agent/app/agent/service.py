"""One chat turn: admission (kill switch, budget, rate limits) → input safety → graph
(streamed through the verifier) → final 'done' event."""

import hashlib
from collections.abc import AsyncIterator
from dataclasses import dataclass
from typing import Any

from langgraph.graph.state import CompiledStateGraph

from app.abuse.guard import Caller, Guard, usage_cost
from app.agent.cms import CmsClient
from app.agent.graph import TurnContext
from app.agent.identity import ChatIdentity
from app.agent.prompts import PROMPT_VERSION
from app.agent.state import to_dict
from app.llm import ChatProvider, Message
from app.llm.messages import Usage
from app.observability.setup import report_error
from app.observability.tracing import NoopTracer, Span, Tracer, child_span, new_trace_id
from app.safety import BLOCKED_MESSAGE
from app.safety.checkers import InputChecker, NoChecker
from app.safety.local import check_input

Event = dict[str, Any]


@dataclass
class TurnDeps:
    graph: CompiledStateGraph[Any, Any, Any, Any]
    provider: ChatProvider
    guard: Guard
    checker: InputChecker = NoChecker()
    tracer: Tracer = NoopTracer()


def _done(state: dict[str, Any], stop: str | None = None) -> Event:
    return {
        "type": "done",
        "citations": state.get("citations", []),
        "handoff": bool(state.get("handoff")),
        "cartChanged": bool(state.get("cart_changed")),
        "tools": state.get("tools_used", []),
        "verifierBlocks": state.get("verifier_blocks", 0),
        "usage": _usage(state),
        "evidence": _evidence(state),
        "stop": stop if stop is not None else state.get("stop", ""),
    }


def _usage(state: dict[str, Any]) -> dict[str, Any]:
    usage = Usage(state.get("turn_input_tokens", 0), state.get("turn_output_tokens", 0))
    return {
        "inputTokens": usage.input_tokens,
        "outputTokens": usage.output_tokens,
        "modelCalls": state.get("model_calls", 0),
        "costUsd": round(usage_cost(usage), 8),
    }


def _evidence(state: dict[str, Any]) -> list[str]:
    """Tool results from this turn. Only trusted callers (evals) receive them (main.py)."""
    messages = state.get("messages", [])[state.get("turn_start", 0) :]
    return [m["content"] for m in messages if m.get("role") == "tool"]


TRIVIAL_MESSAGE = (
    "I'm not sure what you're looking for yet. Tell me what you need, for example "
    '"a gift under 500 pesos", "scented candles" or "where is my order".'
)


def _is_trivial(text: str) -> bool:
    """Emoji or punctuation only: nothing to answer (and filters misread it as an attack)."""
    return not any(ch.isalnum() for ch in text)


def _refuse(message: str, stop: str) -> list[Event]:
    return [{"type": "token", "text": message}, _done({}, stop)]


async def _precheck(deps: TurnDeps, caller: Caller, text: str) -> list[Event] | None:
    """Cheap checks first; nothing here calls the model."""
    refusal = await deps.guard.admit(caller)
    if refusal:
        return _refuse(refusal.message, refusal.reason)
    if _is_trivial(text):
        return _refuse(TRIVIAL_MESSAGE, "trivial")
    if blocked := check_input(text):
        return _refuse(blocked, "blocked")
    if await deps.checker.check(text):
        return _refuse(BLOCKED_MESSAGE, "safety")
    return None


def _start_span(
    deps: TurnDeps, identity: ChatIdentity, caller: Caller, text: str, trace_id: str
) -> Span:
    thread = hashlib.sha256(identity.thread_id.encode()).hexdigest()[:16]  # no raw ids in traces
    return deps.tracer.start_turn(
        "chat-turn",
        trace_id,
        input=text,
        metadata={
            "channel": identity.channel,
            "thread": thread,
            "trusted": caller.trusted,
            "prompt_version": PROMPT_VERSION,
        },
    )


def _finish_span(span: Span, done: Event, answer: str) -> None:
    span.update(
        output=answer,
        level="WARNING" if done.get("stop") else "DEFAULT",
        metadata={
            "stop": done.get("stop", ""),
            "tools": done.get("tools", []),
            "usage": done.get("usage", {}),
            "verifier_blocks": done.get("verifierBlocks", 0),
        },
    )


async def run_turn(
    deps: TurnDeps,
    identity: ChatIdentity,
    text: str,
    caller: Caller,
    cms: CmsClient | None = None,
    trace_id: str = "",
) -> AsyncIterator[Event]:
    """Every turn gets a trace id (even without Langfuse); `done` carries it so a failure can
    be quoted and found in traces and error reports."""
    span = _start_span(deps, identity, caller, text, trace_id or new_trace_id())
    answer = ""
    try:
        async for event in _turn_events(deps, identity, text, caller, cms, span):
            if event["type"] == "token":
                answer += event["text"]
            elif event["type"] == "done":
                event = {**event, "traceId": span.trace_id}
                _finish_span(span, event, answer)
            yield event
    except Exception as error:
        span.update(level="ERROR", status_message=type(error).__name__)
        report_error(error, span.trace_id)
        raise
    finally:
        span.end()


async def _turn_events(
    deps: TurnDeps,
    identity: ChatIdentity,
    text: str,
    caller: Caller,
    cms: CmsClient | None,
    span: Span,
) -> AsyncIterator[Event]:
    with child_span(span, "admission", "guardrail") as admission:
        refused = await _precheck(deps, caller, text)
        admission.update(output={"refused": refused[-1]["stop"] if refused else ""})
    if refused:
        for event in refused:
            yield event
        return
    client = cms or CmsClient(identity.token, trace_id=span.trace_id)
    config: Any = {"configurable": {"thread_id": identity.thread_id}}
    user = {"messages": [to_dict(Message("user", text))]}
    context = TurnContext(deps.provider, client, deps.guard, span)
    try:
        async for event in deps.graph.astream(user, config, context=context, stream_mode="custom"):
            yield event
        snapshot = await deps.graph.aget_state(config)
        yield _done(snapshot.values)
    finally:
        if cms is None:
            await client.aclose()


async def collect_turn(events: AsyncIterator[Event]) -> dict[str, Any]:
    """Non-streaming form for server-to-server callers (Meta worker, evals)."""
    answer, done = "", {}
    async for event in events:
        if event["type"] == "token":
            answer += event["text"]
        elif event["type"] == "done":
            done = event
    return {"answer": answer.strip(), **{k: v for k, v in done.items() if k != "type"}}
