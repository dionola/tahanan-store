import json
from collections.abc import AsyncIterator

import httpx
import pytest
import respx

from app import main
from app.agent.cms import CmsClient
from tests.agent import fake_cms
from tests.conftest import CMS, SERVICE, make_token


@pytest.fixture
async def api(monkeypatch: pytest.MonkeyPatch) -> AsyncIterator[httpx.AsyncClient]:
    original = CmsClient.__init__

    def init(
        self: CmsClient, token: str, http: httpx.AsyncClient | None = None, trace_id: str = ""
    ) -> None:
        original(self, token, http or httpx.AsyncClient(base_url=CMS), trace_id)

    monkeypatch.setattr(CmsClient, "__init__", init)
    async with main.lifespan(main.app):
        transport = httpx.ASGITransport(app=main.app)
        async with httpx.AsyncClient(transport=transport, base_url="http://agent") as client:
            yield client


async def test_health(api: httpx.AsyncClient) -> None:
    body = (await api.get("/health")).json()
    assert body["llm_provider"] == "mock" and body["memory"] == "in-process"
    assert body["prompt_version"]


@respx.mock(assert_all_mocked=False, assert_all_called=False)
async def test_sync_chat(api: httpx.AsyncClient, respx_mock: respx.MockRouter) -> None:
    fake_cms.install(respx_mock)
    respx_mock.route(host="agent").pass_through()
    response = await api.post(
        "/chat/sync", json={"message": "Show me baskets", "identity": make_token()}
    )
    assert response.status_code == 200
    body = response.json()
    assert body["tools"] == ["search_products"]
    assert "evidence" not in body  # browsers never get raw tool results
    assert body["usage"]["modelCalls"] >= 1


@respx.mock(assert_all_mocked=False, assert_all_called=False)
async def test_trusted_sync_chat_gets_evidence(
    api: httpx.AsyncClient, respx_mock: respx.MockRouter
) -> None:
    fake_cms.install(respx_mock)
    respx_mock.route(host="agent").pass_through()
    response = await api.post(
        "/chat/sync",
        json={"message": "Show me baskets", "identity": make_token(sid="ev")},
        headers={"authorization": f"Bearer {SERVICE}"},
    )
    evidence = response.json()["evidence"]
    assert len(evidence) == 1 and isinstance(evidence[0], str)


@respx.mock(assert_all_mocked=False, assert_all_called=False)
async def test_sse_chat_wire_format(api: httpx.AsyncClient, respx_mock: respx.MockRouter) -> None:
    fake_cms.install(respx_mock)
    respx_mock.route(host="agent").pass_through()
    response = await api.post(
        "/chat", json={"message": "How long is shipping?", "identity": make_token(sid="x")}
    )
    events = [
        json.loads(line[6:]) for line in response.text.split("\n\n") if line.startswith("data: ")
    ]
    first_citation = next(i for i, e in enumerate(events) if e.get("event") == "citations")
    first_delta = next(i for i, e in enumerate(events) if "delta" in e)
    assert first_citation < first_delta
    assert events[-1]["done"] is True and "evidence" not in events[-1]


async def test_bad_identity_is_401(api: httpx.AsyncClient) -> None:
    response = await api.post("/chat", json={"message": "hi", "identity": "x" * 20})
    assert response.status_code == 401


async def test_extra_request_fields_are_rejected(api: httpx.AsyncClient) -> None:
    body = {"message": "hi", "identity": make_token(), "customer_id": 1}
    assert (await api.post("/chat/sync", json=body)).status_code == 422


async def test_rate_limit_per_ip(api: httpx.AsyncClient, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(main.settings, "rate_limit_ip_per_minute", 1)
    first = await api.post("/chat/sync", json={"message": "hello", "identity": make_token(sid="a")})
    second = await api.post(
        "/chat/sync", json={"message": "hello", "identity": make_token(sid="b")}
    )
    assert first.json()["stop"] != "rate_limit"
    assert second.json() == {**second.json(), "stop": "rate_limit"}
    assert "Too many messages" in second.json()["answer"]


async def test_trusted_callers_skip_the_ip_limit_but_not_the_user_limit(
    api: httpx.AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(main.settings, "rate_limit_ip_per_minute", 1)
    monkeypatch.setattr(main.settings, "rate_limit_session_per_minute", 2)
    headers = {"authorization": f"Bearer {SERVICE}"}
    stops = []
    for sid in ["a", "b", "a", "a"]:
        body = {
            "message": "hello",
            "identity": make_token(sid=sid, ch="messenger", ext=f"psid-{sid}"),
        }
        stops.append((await api.post("/chat/sync", json=body, headers=headers)).json()["stop"])
    assert "rate_limit" not in stops[:3]
    assert stops[3] == "rate_limit"


async def test_channel_identities_need_the_service_token(api: httpx.AsyncClient) -> None:
    body = {"message": "hi", "identity": make_token(ch="messenger", ext="psid")}
    assert (await api.post("/chat/sync", json=body)).status_code == 403


def test_client_ip_honours_trusted_proxy_hops(monkeypatch: pytest.MonkeyPatch) -> None:
    from starlette.requests import Request

    scope = {
        "type": "http",
        "headers": [(b"x-forwarded-for", b"6.6.6.6, 198.51.100.7")],
        "client": ("10.0.0.1", 1),
    }
    request = Request(scope)
    assert main.client_ip(request) == "10.0.0.1"
    monkeypatch.setattr(main.settings, "trusted_proxy_hops", 1)
    assert main.client_ip(request) == "198.51.100.7"


async def test_kill_switch_and_budget(
    api: httpx.AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    deps = main.app.state.deps
    await deps.guard.store.set_flag("chat_disabled", True)
    body = {"message": "hello", "identity": make_token(sid="k")}
    assert (await api.post("/chat/sync", json=body)).json()["stop"] == "kill_switch"
    await deps.guard.store.set_flag("chat_disabled", False)
    deps.guard._flag_cache = None  # noqa: SLF001
    monkeypatch.setattr(main.settings, "daily_budget_usd", 0.0)
    answer = (await api.post("/chat/sync", json=body)).json()
    assert answer["stop"] == "budget" and "resting for today" in answer["answer"]


def test_real_provider_comes_from_config(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(main.settings, "llm_provider", "bedrock")
    monkeypatch.setattr(main, "default_provider", lambda: "real")
    assert main.make_provider() == "real"


@respx.mock(assert_all_mocked=False, assert_all_called=False)
async def test_trace_id_reaches_header_done_event_and_cms(
    api: httpx.AsyncClient, respx_mock: respx.MockRouter
) -> None:
    fake_cms.install(respx_mock)
    respx_mock.route(host="agent").pass_through()
    response = await api.post(
        "/chat/sync", json={"message": "Show me baskets", "identity": make_token(sid="tr")}
    )
    trace_id = response.headers["x-trace-id"]
    assert len(trace_id) == 32 and response.json()["traceId"] == trace_id
    cms_calls = [c for c in respx_mock.calls if c.request.url.host != "agent"]
    assert cms_calls and all(c.request.headers["x-trace-id"] == trace_id for c in cms_calls)
    stream = await api.post("/chat", json={"message": "hello", "identity": make_token(sid="tr2")})
    assert len(stream.headers["x-trace-id"]) == 32


async def test_security_headers_on_every_response(api: httpx.AsyncClient) -> None:
    response = await api.get("/health")
    assert response.headers["x-content-type-options"] == "nosniff"
    assert response.headers["x-frame-options"] == "DENY"
    assert response.headers["cache-control"] == "no-store"
    assert "default-src 'none'" in response.headers["content-security-policy"]
