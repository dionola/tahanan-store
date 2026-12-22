import os
from typing import Literal

from pydantic import SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict

from app.ssm import load_ssm_parameters

ProviderName = Literal["mock", "bedrock", "azure_openai", "vertex", "openai"]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    cms_url: str = "http://localhost:3000"
    client_url: str = "http://localhost:5173"
    request_timeout_seconds: float = 12.0
    max_message_length: int = 2000

    # Identity + CMS internal API (shared with the CMS; never sent to the model)
    chat_identity_secret: SecretStr = SecretStr("")
    agent_service_token: SecretStr = SecretStr("")

    # Memory: LangGraph Postgres checkpointer when set, in-process memory otherwise (tests)
    database_url: str = ""
    db_pool_max: int = 2

    # Budgets (docs/DECISIONS.md D20)
    agent_max_model_calls_per_turn: int = 5
    agent_max_tokens_per_turn: int = 30000
    agent_max_turns_per_thread: int = 40
    agent_history_messages: int = 16
    rag_min_confidence: float = 0.15

    # Safety (ADR 0009). Input checks: local always + optional provider checker.
    # Output: the model provider's own filter (Bedrock guardrail, Azure filter, Vertex settings).
    safety_provider: Literal["none", "mock", "azure_content_safety"] = "none"
    bedrock_guardrail_id: str = ""
    bedrock_guardrail_version: str = ""
    azure_content_safety_endpoint: str = ""
    azure_content_safety_key: SecretStr = SecretStr("")
    azure_content_safety_api_version: str = ""  # e.g. 2024-09-01 (GA on 2026-12-06)
    azure_content_safety_block_severity: int = 4

    # Abuse protection, all stored in Postgres (docs/DECISIONS.md D32-D36)
    rate_limit_ip_per_minute: int = 20
    rate_limit_session_per_minute: int = 8
    rate_limit_session_per_day: int = 150
    trusted_proxy_hops: int = 0  # 1 behind Lambda Function URL / Container Apps / Cloud Run
    daily_budget_usd: float = 1.0
    # Whole store, chat and search together; the owner's saved limit in ai_budget.settings wins.
    ai_monthly_budget_usd: float = 3.0
    budget_timezone: str = "Asia/Manila"
    agent_kill_switch: bool = False  # env override; the DB flag "chat_disabled" also works
    # USD per 1M tokens for the configured model (set with LLM_MODEL; mock costs nothing)
    llm_price_input_per_mtok: float = 0.0
    llm_price_output_per_mtok: float = 0.0
    # USD per guardrail text unit (1,000 characters), all paid policies together; 0 = no guardrail
    guardrail_price_per_unit: float = 0.0

    # LLM provider chain (docs/DECISIONS.md D13-D16). "mock" is for tests/CI only.
    llm_provider: ProviderName = "mock"
    llm_model: str = ""
    llm_fallback_provider: ProviderName | Literal[""] = ""
    llm_fallback_model: str = ""
    llm_max_attempts: int = 3
    llm_first_event_timeout_seconds: float = 15.0
    llm_idle_timeout_seconds: float = 30.0
    llm_request_timeout_seconds: float = 60.0
    llm_send_temperature: bool = False  # GPT-5-class reasoning models reject it

    # Bedrock (AWS_REGION is set by Lambda itself; never set it in IaC)
    aws_region: str = "ap-southeast-1"
    # Startup target: role assumed with the Vercel OIDC token instead of stored keys.
    aws_oidc_role_arn: str = ""
    bedrock_cache_prompts: bool = True

    # Azure OpenAI / Foundry (api key for local runs; managed identity on Azure, phase 12)
    azure_openai_endpoint: str = ""
    azure_openai_api_version: str = ""
    azure_openai_api_key: SecretStr = SecretStr("")
    # "key" for local runs; "managed_identity" on Container Apps (no keys).
    azure_auth: Literal["key", "managed_identity"] = "key"
    azure_client_id: str = ""  # user-assigned identity's client id

    # OpenAI
    openai_api_key: SecretStr = SecretStr("")

    # Vertex AI
    gcp_project: str = ""
    gcp_location: str = "global"
    # Vertex safety settings (GCP target's provider safety layer): one threshold
    # for harassment, hate, sexual and dangerous content. A block ends with stop reason "safety".
    vertex_safety_threshold: Literal[
        "OFF", "BLOCK_ONLY_HIGH", "BLOCK_MEDIUM_AND_ABOVE", "BLOCK_LOW_AND_ABOVE"
    ] = "BLOCK_MEDIUM_AND_ABOVE"

    langfuse_public_key: str = ""
    langfuse_secret_key: SecretStr = SecretStr("")
    langfuse_host: str = "https://cloud.langfuse.com"
    langfuse_sample_rate: float = 1.0
    # Off by default: traces carry timings, tools, tokens and errors, not chat text (ADR 0012).
    langfuse_capture_content: bool = False
    sentry_dsn: SecretStr = SecretStr("")
    sentry_traces_sample_rate: float = 0.1
    app_environment: str = "local"
    app_release: str = ""


# On AWS, secrets come from SSM Parameter Store (ADR 0014); a no-op elsewhere.
load_ssm_parameters(os.environ.get("SSM_PARAMETER_PREFIX", ""))
settings = Settings()
