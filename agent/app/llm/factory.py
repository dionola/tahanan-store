"""Build the configured provider chain. SDKs are imported lazily so a target only needs
the SDK for the provider it actually uses."""

from collections.abc import Callable
from functools import lru_cache
from typing import Any

from app.config import ProviderName, Settings, settings
from app.llm.base import ChatProvider
from app.llm.mock import MockProvider
from app.llm.resilience import ResilientProvider, RetryPolicy


class ConfigError(ValueError):
    pass


def _require(value: str, name: str) -> str:
    if not value:
        raise ConfigError(f"{name} must be set for this provider")
    return value


def _bedrock(model: str, cfg: Settings) -> ChatProvider:
    import boto3
    from botocore.config import Config

    from app.llm.bedrock import BedrockProvider

    session: Any = boto3
    if cfg.aws_oidc_role_arn:
        from app.aws_oidc import web_identity_session

        session = web_identity_session(cfg.aws_oidc_role_arn, cfg.aws_region)
    client = session.client(
        "bedrock-runtime",
        region_name=cfg.aws_region,
        config=Config(read_timeout=cfg.llm_request_timeout_seconds, retries={"max_attempts": 1}),
    )
    guardrail = (
        (cfg.bedrock_guardrail_id, cfg.bedrock_guardrail_version)
        if cfg.bedrock_guardrail_id and cfg.bedrock_guardrail_version
        else None
    )
    return BedrockProvider(
        model, client, cache_prompts=cfg.bedrock_cache_prompts, guardrail=guardrail
    )


def _azure_credentials(cfg: Settings) -> dict[str, Any]:
    if cfg.azure_auth == "managed_identity":
        from app.azure_identity import COGNITIVE_SERVICES, ManagedIdentityToken

        return {
            "azure_ad_token_provider": ManagedIdentityToken(COGNITIVE_SERVICES, cfg.azure_client_id)
        }
    return {
        "api_key": _require(cfg.azure_openai_api_key.get_secret_value(), "AZURE_OPENAI_API_KEY")
    }


def _azure(model: str, cfg: Settings) -> ChatProvider:
    import openai

    from app.llm.openai_compat import OpenAICompatProvider

    client = openai.AsyncAzureOpenAI(
        azure_endpoint=_require(cfg.azure_openai_endpoint, "AZURE_OPENAI_ENDPOINT"),
        api_version=_require(cfg.azure_openai_api_version, "AZURE_OPENAI_API_VERSION"),
        timeout=cfg.llm_request_timeout_seconds,
        max_retries=0,
        **_azure_credentials(cfg),
    )
    return OpenAICompatProvider("azure_openai", model, client, cfg.llm_send_temperature)


def _openai(model: str, cfg: Settings) -> ChatProvider:
    import openai

    from app.llm.openai_compat import OpenAICompatProvider

    client = openai.AsyncOpenAI(
        api_key=_require(cfg.openai_api_key.get_secret_value(), "OPENAI_API_KEY"),
        timeout=cfg.llm_request_timeout_seconds,
        max_retries=0,
    )
    return OpenAICompatProvider("openai", model, client, cfg.llm_send_temperature)


def _vertex(model: str, cfg: Settings) -> ChatProvider:
    from google import genai

    from app.llm.vertex import VertexProvider, safety_settings

    client = genai.Client(
        vertexai=True,
        project=_require(cfg.gcp_project, "GCP_PROJECT"),
        location=cfg.gcp_location,
    )
    return VertexProvider(model, client, safety_settings(cfg.vertex_safety_threshold))


def _mock(model: str, cfg: Settings) -> ChatProvider:
    return MockProvider(model=model or "mock-1")


BUILDERS: dict[str, Callable[[str, Settings], ChatProvider]] = {
    "mock": _mock,
    "bedrock": _bedrock,
    "azure_openai": _azure,
    "openai": _openai,
    "vertex": _vertex,
}


def build_one(name: ProviderName, model: str, cfg: Settings) -> ChatProvider:
    if name != "mock":
        _require(model, "LLM_MODEL / LLM_FALLBACK_MODEL")
    return BUILDERS[name](model, cfg)


def build_provider(cfg: Settings, **overrides: Any) -> ResilientProvider:
    chain = [build_one(cfg.llm_provider, cfg.llm_model, cfg)]
    if cfg.llm_fallback_provider:
        chain.append(build_one(cfg.llm_fallback_provider, cfg.llm_fallback_model, cfg))
    policy = RetryPolicy(
        max_attempts=cfg.llm_max_attempts,
        first_event_timeout=cfg.llm_first_event_timeout_seconds,
        idle_timeout=cfg.llm_idle_timeout_seconds,
        **overrides,
    )
    return ResilientProvider(chain, policy)


@lru_cache(maxsize=1)
def default_provider() -> ResilientProvider:
    """The process-wide provider built from environment settings."""
    return build_provider(settings)
