# LLM provider layer: Bedrock Converse, Azure OpenAI, Vertex AI Gemini, OpenAI

## What it is
One async interface (`agent/app/llm/`) for "send messages + tool definitions, stream back
text, tool calls and token usage", with an adapter per provider:

| Provider | API used | Tool call format | Streaming quirk |
|---|---|---|---|
| Amazon Bedrock | `ConverseStream` (one format for every Bedrock model) | `toolUse` block; result goes back as `toolResult` inside a **user** message | Tool input arrives as JSON **string fragments** per content block |
| Azure OpenAI / Foundry | Chat Completions via `AsyncAzureOpenAI` (model = **deployment** name) | `tool_calls[].function.arguments` (JSON string); result is a `tool` role message | Fragments keyed by `index`; usage only arrives with `stream_options.include_usage` |
| OpenAI | Same adapter, `AsyncOpenAI` | same | same; GPT-5-class reasoning models reject `temperature` |
| Vertex AI Gemini | `google-genai`, `client.aio.models.generate_content_stream` | `function_call` part; result is a `function_response` part | Calls usually arrive whole; Gemini 3 needs the `thought_signature` sent back next turn |

## Why it's used here
- The same agent runs on AWS, Azure, GCP and a startup stack, chosen by config.
- The cross-provider eval (phase 6) needs identical requests to each provider.
- The old code silently swallowed every model error. Now errors are typed, retried only when
  it makes sense, fall back to a second provider, and are counted.

## Alternatives
LangChain chat model classes, LiteLLM or an AI gateway (Vercel AI Gateway, Portkey, Bedrock
cross-region inference profiles for capacity), provider SDKs called directly. See ADR 0007.

## How it maps to work and to each cloud
| Concept | AWS | Azure | GCP |
|---|---|---|---|
| Hosted model API | Bedrock Runtime (`Converse`) | Azure OpenAI / Foundry Models | Vertex AI (`generateContent`) |
| Keyless auth from compute | IAM role (`bedrock:InvokeModelWithResponseStream`) | Managed identity + Entra ID token | Service account (ADC) |
| Prompt caching | `cachePoint` blocks | automatic for long prompts | context caching / implicit cache |
| Capacity for steady load | Provisioned Throughput, cross-region inference | PTU deployments | Provisioned Throughput |
| Safety layer (phase 4) | Bedrock Guardrails | Content Safety / Prompt Shields | Gemini safety settings |

You already use Bedrock at work. The new parts are the Azure *deployment* concept, Gemini's
"parts" message model, and handling streaming tool calls by hand.

## AIP-C01 domains
- **Foundation model integration**: Converse API, tool use, streaming.
- **Operational efficiency**: retries, fallbacks, prompt caching, token usage.
- **Troubleshooting**: throttling vs validation errors.

## Interview questions
1. **Why retry only before the first token?** After text has reached the user, a retry would repeat or contradict it. Before the first token, retrying or falling back is invisible to the user. Mid-stream failures surface as an error, and the client offers "try again".
2. **What is full jitter and why use it?** Sleep a random time in `[0, min(cap, base·2^attempt)]`. Many clients throttled at the same moment would otherwise retry in lockstep and get throttled again; jitter spreads them out.
3. **Converse vs InvokeModel on Bedrock?** InvokeModel takes each model family's native JSON. Converse is one message/tool format across all Bedrock models, so changing models is config, not code. Converse also exposes cache points, guardrails and usage uniformly.
4. **How do you stop two retry layers multiplying?** Turn off SDK retries (`max_retries=0` for OpenAI, `retries.max_attempts=1` in botocore) and keep one policy in `ResilientProvider`. 3 SDK retries × 3 app retries would be 9 calls per failure.
5. **How do tool calls stream differently between OpenAI and Bedrock?** OpenAI sends `tool_calls` fragments keyed by `index` (id and name first, then argument text). Bedrock opens a `contentBlockStart` with the tool id and name, then sends `toolUse.input` string fragments, then `contentBlockStop`. Both need accumulation before JSON parsing.
