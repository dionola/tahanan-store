"""A small tracing interface so the agent never imports Langfuse directly.

Spans are passed explicitly (parent.child(...)) instead of through OpenTelemetry's implicit
context: the turn runs inside an async generator and LangGraph tasks, where implicit context
attach/detach is fragile.
"""

import secrets
from collections.abc import Iterator
from contextlib import contextmanager
from typing import Any, Protocol

CONTENT_FIELDS = ("input", "output")


def new_trace_id() -> str:
    """W3C trace id (32 hex chars), the same format Langfuse and OpenTelemetry use."""
    return secrets.token_hex(16)


class Span(Protocol):
    trace_id: str

    def child(self, name: str, as_type: str = "span", **fields: Any) -> "Span": ...

    def update(self, **fields: Any) -> None: ...

    def end(self) -> None: ...


class Tracer(Protocol):
    name: str

    def start_turn(self, name: str, trace_id: str, **fields: Any) -> Span: ...

    def flush(self) -> None: ...


class NoopSpan:
    def __init__(self, trace_id: str = "") -> None:
        self.trace_id = trace_id

    def child(self, name: str, as_type: str = "span", **fields: Any) -> Span:
        return self

    def update(self, **fields: Any) -> None:
        return None

    def end(self) -> None:
        return None


class NoopTracer:
    name = "none"

    def start_turn(self, name: str, trace_id: str, **fields: Any) -> Span:
        return NoopSpan(trace_id)

    def flush(self) -> None:
        return None


@contextmanager
def child_span(parent: Span, name: str, as_type: str = "span", **fields: Any) -> Iterator[Span]:
    """Open a child span; mark it ERROR if the block raises; always end it."""
    span = parent.child(name, as_type, **fields)
    try:
        yield span
    except Exception as error:
        span.update(level="ERROR", status_message=type(error).__name__)
        raise
    finally:
        span.end()


class LangfuseSpan:
    """Adapter over a Langfuse observation. Drops input/output unless content capture is on."""

    def __init__(self, observation: Any, trace_id: str, capture_content: bool) -> None:
        self._observation = observation
        self.trace_id = trace_id
        self._capture = capture_content

    def _fields(self, fields: dict[str, Any]) -> dict[str, Any]:
        if self._capture:
            return fields
        return {k: v for k, v in fields.items() if k not in CONTENT_FIELDS}

    def child(self, name: str, as_type: str = "span", **fields: Any) -> Span:
        observation = self._observation.start_observation(
            name=name, as_type=as_type, **self._fields(fields)
        )
        return LangfuseSpan(observation, self.trace_id, self._capture)

    def update(self, **fields: Any) -> None:
        self._observation.update(**self._fields(fields))

    def end(self) -> None:
        self._observation.end()


class LangfuseTracer:
    name = "langfuse"

    def __init__(self, client: Any, capture_content: bool = False) -> None:
        self._client = client
        self._capture = capture_content

    def start_turn(self, name: str, trace_id: str, **fields: Any) -> Span:
        root = LangfuseSpan(None, trace_id, self._capture)
        observation = self._client.start_observation(
            trace_context={"trace_id": trace_id}, name=name, as_type="agent", **root._fields(fields)
        )
        return LangfuseSpan(observation, trace_id, self._capture)

    def flush(self) -> None:
        self._client.flush()
