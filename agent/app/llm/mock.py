"""Deterministic provider for tests and CI. Never used when a real provider is configured."""

from collections.abc import AsyncIterator, Callable, Sequence

from app.llm.messages import ChatRequest, StopEvent, StreamEvent, TextDelta, Usage, UsageEvent

Responder = Callable[[ChatRequest], Sequence[StreamEvent]]


def echo_responder(request: ChatRequest) -> list[StreamEvent]:
    last = request.messages[-1].content if request.messages else ""
    words = f"[mock] {last[:300]}".split(" ")
    events: list[StreamEvent] = [TextDelta(word + " ") for word in words]
    usage = Usage(
        input_tokens=sum(len(m.content) for m in request.messages) // 4, output_tokens=len(words)
    )
    return [*events, UsageEvent(usage), StopEvent("end_turn")]


class MockProvider:
    def __init__(
        self,
        responder: Responder = echo_responder,
        model: str = "mock-1",
        failures: Sequence[Exception] = (),
    ) -> None:
        self.name = "mock"
        self.model = model
        self._responder = responder
        self._failures = list(failures)
        self.requests: list[ChatRequest] = []

    async def stream(self, request: ChatRequest) -> AsyncIterator[StreamEvent]:
        self.requests.append(request)
        if self._failures:
            raise self._failures.pop(0)
        for event in self._responder(request):
            yield event
