import httpx
import pytest
import respx

from app.azure_identity import API_VERSION, COGNITIVE_SERVICES, ManagedIdentityToken

ENV = {"IDENTITY_ENDPOINT": "http://localhost:42356/msi/token", "IDENTITY_HEADER": "h"}


@respx.mock
async def test_fetches_once_and_caches_until_near_expiry(monkeypatch: pytest.MonkeyPatch) -> None:
    route = respx.get(ENV["IDENTITY_ENDPOINT"]).respond(
        json={"access_token": "t1", "expires_on": "2000"}
    )
    monkeypatch.setattr("app.azure_identity.time.time", lambda: 1000.0)
    token = ManagedIdentityToken(COGNITIVE_SERVICES, "client-1", httpx.AsyncClient(), ENV)
    assert await token() == "t1"
    assert await token() == "t1"
    assert route.call_count == 1
    request = route.calls.last.request
    assert request.headers["X-IDENTITY-HEADER"] == "h"
    assert request.url.params["resource"] == COGNITIVE_SERVICES
    assert request.url.params["api-version"] == API_VERSION
    assert request.url.params["client_id"] == "client-1"

    monkeypatch.setattr("app.azure_identity.time.time", lambda: 1750.0)  # within 5 min of expiry
    route.respond(json={"access_token": "t2", "expires_on": "5000"})
    assert await token() == "t2"


@respx.mock
async def test_system_identity_sends_no_client_id() -> None:
    route = respx.get(ENV["IDENTITY_ENDPOINT"]).respond(
        json={"access_token": "t", "expires_on": "9999999999"}
    )
    await ManagedIdentityToken("https://storage.azure.com", http=httpx.AsyncClient(), env=ENV)()
    assert "client_id" not in route.calls.last.request.url.params


def test_off_azure_fails_clearly() -> None:
    with pytest.raises(ValueError, match="not on Azure"):
        ManagedIdentityToken(COGNITIVE_SERVICES, env={})
