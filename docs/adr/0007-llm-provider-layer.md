# ADR 0007 — Own async LLM provider layer (Bedrock, Azure OpenAI, Vertex, OpenAI)

**Status:** accepted (v2 phase 2)

## Context

The same agent must run on four deploy targets, each with its own model provider: Bedrock on
AWS, Azure OpenAI/Foundry on Azure, Vertex AI on GCP, and any of them on the startup stack.
The old code called Bedrock `invoke_model` synchronously inside async code and turned every
error into `None`, which silently produced template answers (audit #7).

## Decision

`agent/app/llm/` defines a small provider-neutral interface:

- `ChatProvider.stream(ChatRequest) -> AsyncIterator[StreamEvent]`, where events are `TextDelta`,
  `ToolCallEvent`, `UsageEvent` and `StopEvent`. Tools are JSON Schema `ToolSpec`s.
- Adapters: `BedrockProvider` (Converse/ConverseStream, prompt-cache points),
  `OpenAICompatProvider` (Chat Completions; OpenAI and Azure OpenAI share it) and
  `VertexProvider` (google-genai, thought signatures kept). `MockProvider` is for tests/CI only.
- `ResilientProvider` wraps a chain: per-event timeouts, retries with full jitter **only before
  the first streamed event**, then fallback to the next provider. Failures are mapped to
  `RetryableLLMError` / `FatalLLMError`, counted, logged, and end in `LLMUnavailableError`.
  The caller then shows `USER_FALLBACK_MESSAGE`, never a silent template.
- The provider is chosen by config (`LLM_PROVIDER`, `LLM_MODEL`, `LLM_FALLBACK_*`). SDKs are
  imported lazily, and SDK-level retries are switched off so only one layer retries.

## Alternatives considered

- **LangChain chat models** (`ChatBedrockConverse`, `AzureChatOpenAI`, `ChatVertexAI`): less code,
  but more dependencies and a bigger surface to keep in step with four SDKs, and less to
  explain in an interview. LangGraph doesn't require them.
- **LiteLLM / an AI gateway**: one API for every provider. Good at scale (it's in the scaling
  notes), but it hides exactly the per-provider differences this project exists to learn.
- **Bedrock `invoke_model` with Anthropic's native body**: model-specific. Converse is one
  format for every Bedrock model, so swapping Haiku for Nova is config only.

## Consequences

- Adding a provider = one adapter + a converter test with a fake client.
- Streaming retries stop at the first token. A mid-stream failure surfaces to the user as an
  error instead of a garbled duplicated answer.
- Model IDs, endpoints and API versions are config. They're filled in during the real-provider
  step, after checking each provider's current docs and regional availability.
