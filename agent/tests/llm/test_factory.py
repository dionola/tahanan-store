import sys
from types import SimpleNamespace as NS
from typing import Any

import pytest

from app.config import Settings
from app.llm.bedrock import BedrockProvider
from app.llm.factory import ConfigError, build_provider
from app.llm.mock import MockProvider
from app.llm.openai_compat import OpenAICompatProvider
from app.llm.threading_bridge import iterate_in_thread
from app.llm.vertex import VertexProvider


def chain(cfg: Settings) -> list[Any]:
    return build_provider(cfg)._chain  # noqa: SLF001 - inspecting the built chain


def test_default_is_mock() -> None:
    assert isinstance(chain(Settings(_env_file=None))[0], MockProvider)


def test_real_provider_requires_a_model() -> None:
    with pytest.raises(ConfigError):
        build_provider(Settings(_env_file=None, llm_provider="bedrock"))


def test_bedrock_with_openai_fallback() -> None:
    cfg = Settings(
        _env_file=None,
        llm_provider="bedrock",
        llm_model="haiku",
        llm_fallback_provider="openai",
        llm_fallback_model="mini",
        openai_api_key="sk-test",
    )
    primary, fallback = chain(cfg)
    assert isinstance(primary, BedrockProvider) and isinstance(fallback, OpenAICompatProvider)


def test_azure_needs_endpoint_version_and_key() -> None:
    cfg = Settings(_env_file=None, llm_provider="azure_openai", llm_model="dep")
    with pytest.raises(ConfigError):
        build_provider(cfg)
    ok = Settings(
        _env_file=None,
        llm_provider="azure_openai",
        llm_model="dep",
        azure_openai_endpoint="https://x.openai.azure.com",
        azure_openai_api_version="2025-01-01",
        azure_openai_api_key="k",
    )
    assert chain(ok)[0].name == "azure_openai"


def test_azure_openai_on_container_apps_uses_managed_identity(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("IDENTITY_ENDPOINT", "http://localhost:42356/msi/token")
    monkeypatch.setenv("IDENTITY_HEADER", "h")
    cfg = Settings(
        _env_file=None,
        llm_provider="azure_openai",
        llm_model="dep",
        azure_openai_endpoint="https://x.openai.azure.com",
        azure_openai_api_version="2025-01-01",
        azure_auth="managed_identity",
        azure_client_id="client-1",
    )
    provider = chain(cfg)[0]
    assert provider.name == "azure_openai"


def test_vertex_builds_client_lazily(monkeypatch: pytest.MonkeyPatch) -> None:
    import google.genai

    monkeypatch.setattr(google.genai, "Client", lambda **kw: NS(kwargs=kw))
    cfg = Settings(_env_file=None, llm_provider="vertex", llm_model="gemini", gcp_project="p")
    provider = chain(cfg)[0]
    assert isinstance(provider, VertexProvider)
    assert sys.modules["google.genai"] is google.genai
    assert len(provider._safety) == 4  # safety settings on by default


async def test_thread_bridge_forwards_errors() -> None:
    def broken() -> Any:
        yield 1
        raise RuntimeError("boom")

    seen = []
    with pytest.raises(RuntimeError):
        async for item in iterate_in_thread(broken):
            seen.append(item)
    assert seen == [1]


def test_bedrock_on_vercel_uses_the_oidc_role(monkeypatch: pytest.MonkeyPatch) -> None:
    import app.aws_oidc as aws_oidc

    seen: dict[str, str] = {}

    def fake_session(role_arn: str, region: str) -> Any:
        seen.update(role=role_arn, region=region)
        return NS(client=lambda *_a, **_k: "bedrock-client")

    monkeypatch.setattr(aws_oidc, "web_identity_session", fake_session)
    cfg = Settings(
        _env_file=None,
        llm_provider="bedrock",
        llm_model="haiku",
        aws_oidc_role_arn="arn:aws:iam::1:role/vercel-agent",
    )
    assert isinstance(chain(cfg)[0], BedrockProvider)
    assert seen == {"role": "arn:aws:iam::1:role/vercel-agent", "region": "ap-southeast-1"}
