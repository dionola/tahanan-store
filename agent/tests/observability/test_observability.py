from collections.abc import Iterator
from typing import Any

import pytest
import sentry_sdk
from opentelemetry.sdk.trace.export.in_memory_span_exporter import InMemorySpanExporter
from pydantic import SecretStr
from sentry_sdk.transport import Transport

from app.config import Settings
from app.observability import setup
from app.observability.redact import redact, redact_text
from app.observability.tracing import (
    LangfuseTracer,
    NoopSpan,
    NoopTracer,
    child_span,
    new_trace_id,
)


def test_redaction() -> None:
    text = "Email ana@example.ph, call 0917 123 4567 or +639171234567, card 4111 1111 1111 1111"
    assert redact_text(text) == "Email [email], call [phone] or [phone], card [card]"
    assert redact_text("Order total ₱1,250.00, 3 in stock") == "Order total ₱1,250.00, 3 in stock"
    assert redact({"a": ["x@y.com", 5], "b": ("09171234567",)}) == {
        "a": ["[email]", 5],
        "b": ["[phone]"],
    }


def test_noop_tracer_still_issues_ids() -> None:
    trace_id = new_trace_id()
    assert len(trace_id) == 32 and int(trace_id, 16) >= 0
    span = NoopTracer().start_turn("t", trace_id)
    assert span.trace_id == trace_id and span.child("c").trace_id == trace_id
    span.update(output="x")
    span.end()
    NoopTracer().flush()


class Recorder(NoopSpan):
    def __init__(self) -> None:
        super().__init__("t")
        self.updates: list[dict[str, Any]] = []
        self.ended = 0

    def update(self, **fields: Any) -> None:
        self.updates.append(fields)

    def end(self) -> None:
        self.ended += 1


def test_child_span_marks_errors_and_always_ends() -> None:
    span = Recorder()
    with pytest.raises(ValueError), child_span(span, "x"):
        raise ValueError("boom")
    assert span.updates == [{"level": "ERROR", "status_message": "ValueError"}] and span.ended == 1


@pytest.fixture
def exporter() -> Iterator[InMemorySpanExporter]:
    yield InMemorySpanExporter()


def langfuse_settings(key: str, **overrides: Any) -> Settings:
    # Langfuse keeps one client per public key, so each test uses its own key.
    return Settings(
        langfuse_public_key=key,
        langfuse_secret_key=SecretStr("sk-test"),
        langfuse_host="http://127.0.0.1:9",
        **overrides,
    )


def spans(tracer: Any, exporter: InMemorySpanExporter) -> dict[str, dict[str, Any]]:
    tracer.flush()
    return {s.name: dict(s.attributes or {}) for s in exporter.get_finished_spans()}


def test_langfuse_tracer_exports_nested_spans_without_content(
    exporter: InMemorySpanExporter,
) -> None:
    assert isinstance(setup.make_tracer(Settings()), NoopTracer)
    tracer = setup.make_tracer(langfuse_settings("pk-test-1"), span_exporter=exporter)
    assert isinstance(tracer, LangfuseTracer)
    trace_id = new_trace_id()
    root = tracer.start_turn("chat-turn", trace_id, input="hi", metadata={"channel": "web"})
    with child_span(root, "model", "generation", input="secret") as generation:
        generation.update(output="reply", usage_details={"input": 3, "output": 1})
    root.end()
    exported = spans(tracer, exporter)
    assert set(exported) == {"chat-turn", "model"}
    assert "langfuse.observation.input" not in exported["chat-turn"]
    assert "langfuse.observation.output" not in exported["model"]
    assert exported["model"]["langfuse.observation.type"] == "generation"
    assert {s.context.trace_id for s in exporter.get_finished_spans()} == {int(trace_id, 16)}


def test_langfuse_content_capture_is_masked(exporter: InMemorySpanExporter) -> None:
    tracer = setup.make_tracer(
        langfuse_settings("pk-test-2", langfuse_capture_content=True), span_exporter=exporter
    )
    root = tracer.start_turn("chat-turn", new_trace_id(), input="mail ana@example.ph")
    root.end()
    assert spans(tracer, exporter)["chat-turn"]["langfuse.observation.input"] == "mail [email]"


class Capture(Transport):
    def __init__(self) -> None:
        super().__init__()
        self.events: list[dict[str, Any]] = []

    def capture_envelope(self, envelope: Any) -> None:
        for item in envelope.items:
            if item.type == "event":
                self.events.append(item.payload.json)


def test_sentry_is_off_without_dsn_and_scrubs_with_one(monkeypatch: pytest.MonkeyPatch) -> None:
    assert setup.init_sentry(Settings()) is False
    transport = Capture()
    real_init = sentry_sdk.init
    monkeypatch.setattr(sentry_sdk, "init", lambda **kw: real_init(transport=transport, **kw))
    cfg = Settings(sentry_dsn=SecretStr("https://public@sentry.invalid/1"))
    try:
        assert setup.init_sentry(cfg) is True
        try:
            raise RuntimeError("refund to ana@example.ph")
        except RuntimeError as error:
            setup.report_error(error, "abc123")
        sentry_sdk.flush()
    finally:
        sentry_sdk.get_client().close()
        sentry_sdk.init()  # back to a disabled client for other tests
    (event,) = transport.events
    assert event["tags"]["trace_id"] == "abc123"
    assert "ana@example.ph" not in str(event) and "[email]" in str(event)
    frames = event["exception"]["values"][0]["stacktrace"]["frames"]
    assert all("vars" not in frame for frame in frames)  # no local variables leave the process
