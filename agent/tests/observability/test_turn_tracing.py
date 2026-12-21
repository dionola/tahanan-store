from typing import Any

import pytest
import respx
from langgraph.checkpoint.memory import InMemorySaver
from opentelemetry.sdk.trace.export.in_memory_span_exporter import InMemorySpanExporter
from pydantic import SecretStr

from app.abuse.guard import Caller, Guard
from app.abuse.store import MemoryStore
from app.agent import graph as graph_module
from app.agent import service
from app.agent.cms import CmsClient
from app.agent.graph import build_graph
from app.agent.identity import verify_identity
from app.agent.service import TurnDeps, run_turn
from app.config import Settings
from app.llm.errors import FatalLLMError
from app.observability.setup import make_tracer
from tests.agent import fake_cms
from tests.agent.test_graph import provider
from tests.conftest import make_token


async def traced_turn(
    text: str, prov: Any, exporter: InMemorySpanExporter, key: str
) -> tuple[list[dict[str, Any]], dict[str, dict[str, Any]], set[int]]:
    cfg = Settings(
        langfuse_public_key=key,
        langfuse_secret_key=SecretStr("sk"),
        langfuse_host="http://127.0.0.1:9",
    )
    tracer = make_tracer(cfg, span_exporter=exporter)
    identity = verify_identity(make_token(sid=key))
    deps = TurnDeps(build_graph(InMemorySaver()), prov, Guard(MemoryStore()), tracer=tracer)
    caller = Caller("203.0.113.1", identity.thread_id, trusted=False)
    cms = CmsClient(identity.token, fake_cms.client())
    events = [e async for e in run_turn(deps, identity, text, caller, cms)]
    tracer.flush()
    finished = exporter.get_finished_spans()
    return (
        events,
        {s.name: dict(s.attributes or {}) for s in finished},
        {s.context.trace_id for s in finished},
    )


@respx.mock
async def test_turn_produces_one_trace_with_model_and_tool_spans() -> None:
    fake_cms.install(respx.mock)
    events, spans, trace_ids = await traced_turn(
        "Show me baskets", provider(), InMemorySpanExporter(), "pk-turn-1"
    )
    assert {"chat-turn", "admission", "model", "search_products"} <= set(spans)
    assert trace_ids == {int(events[-1]["traceId"], 16)}
    assert spans["search_products"]["langfuse.observation.type"] == "tool"
    assert '"input"' in spans["model"]["langfuse.observation.usage_details"]
    assert (
        "thread" in str(spans["chat-turn"])
        and "langfuse.observation.input" not in spans["chat-turn"]
    )


@respx.mock
async def test_model_failure_is_reported_with_the_trace_id(monkeypatch: pytest.MonkeyPatch) -> None:
    fake_cms.install(respx.mock)
    reported: list[tuple[str, str]] = []
    monkeypatch.setattr(
        graph_module, "report_error", lambda e, t: reported.append((type(e).__name__, t))
    )
    events, spans, _ = await traced_turn(
        "hi", provider(failures=[FatalLLMError("auth")]), InMemorySpanExporter(), "pk-turn-2"
    )
    assert events[-1]["stop"] == "unavailable"
    assert reported and reported[0][1] == events[-1]["traceId"]
    assert spans["model"]["langfuse.observation.level"] == "ERROR"


async def test_unexpected_errors_are_reported_and_reraised(monkeypatch: pytest.MonkeyPatch) -> None:
    reported: list[str] = []
    monkeypatch.setattr(service, "report_error", lambda e, t: reported.append(t))

    async def broken(*_: Any) -> None:
        raise RuntimeError("boom")

    monkeypatch.setattr(service, "_precheck", broken)
    identity = verify_identity(make_token())
    deps = TurnDeps(build_graph(InMemorySaver()), provider(), Guard(MemoryStore()))
    caller = Caller("203.0.113.1", identity.thread_id, trusted=False)
    with pytest.raises(RuntimeError):
        _ = [e async for e in run_turn(deps, identity, "hi", caller, trace_id="f" * 32)]
    assert reported == ["f" * 32]
