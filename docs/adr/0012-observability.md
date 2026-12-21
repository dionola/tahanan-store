# ADR 0012: Langfuse traces over OpenTelemetry, Sentry for errors, one trace id everywhere

**Status:** accepted (2026-12-06)

## Context
- **Audit #12:** `langfuse` was a dependency but never imported. There was no error reporting,
  and a failed chat left nothing to look up.
- **Prompt (H):** OpenTelemetry → Langfuse (free tier), Sentry (free tier), and a trace id on
  failures.

## Decision
- **Interface:** `agent/app/observability/tracing.py` defines `Tracer` and `Span`.
  - `LangfuseTracer` wraps the Langfuse v5 SDK, which is built on OpenTelemetry.
  - `NoopTracer` is used when the keys are empty.
  - Agent code never imports Langfuse directly.
- **Span tree per turn:**
  - `chat-turn` (agent), with children `admission` (guardrail), `model` (generation: model
    name, token usage, stop reason, verifier blocks) and one span per tool call (tool, WARNING
    on tool errors).
- **Explicit parents:** spans are passed explicitly (`parent.child(...)`) rather than through
  OpenTelemetry's implicit context. The turn runs inside an async generator and LangGraph tasks,
  where implicit attach/detach is fragile.
- **Trace id:**
  - Every turn gets a W3C trace id, even without Langfuse.
  - It's returned in the `x-trace-id` response header (exposed via CORS) and in `done.traceId`.
  - It's forwarded to the CMS as `x-trace-id`. The CMS logs it on agent-API failures after
    checking it's 32 hex characters.
  - The storefront keeps it on the error element (`data-trace-id`); the visible copy is unchanged.
- **Privacy defaults:**
  - **Langfuse:** no chat text (`LANGFUSE_CAPTURE_CONTENT=false`), so only timings, tools,
    tokens, stop reasons and errors are sent.
  - Thread ids are hashed.
  - A mask removes emails, PH mobile numbers and card numbers from anything sent, even with
    content capture on.
- **Sentry** (`sentry-sdk` 2.77, FastAPI integration, on only when `SENTRY_DSN` is set):
  - Uses `data_collection` (the replacement for the deprecated `send_default_pii`): no user
    info, no request bodies, no stack-frame local variables, no AI inputs/outputs.
  - `before_send` applies the same mask.
  - Model failures that fall back to "assistant unavailable" are reported as handled errors,
    tagged with `trace_id`. Unexpected turn errors are reported and re-raised.
- **Sampling:** Langfuse 1.0 (low traffic, free tier). Sentry request tracing 0.1 (model and
  tool traces live in Langfuse).
- **Tests:** real Langfuse spans go to an in-memory OpenTelemetry exporter, and Sentry events
  to a capturing transport. No account is needed.

## Why sentry-sdk 2.x, not 3.x
3.0.0 shipped on 23 Nov 2026 and is already at 3.0.2. The 2.x line is mature and still
released (2.77.0 on 25 Nov). Revisit after 3.x settles (real-stuff step).

## Not done yet
- **CMS and storefront Sentry:** `@sentry/nextjs` and `@sentry/react` hit the same pnpm
  release-age problem as the AWS SDK (D41). They get added in the real-stuff step. Until then
  the CMS logs agent-API failures with the trace id.
- **Langfuse scores from evals:** the eval runner could post groundedness as Langfuse scores.
  It's optional and not asked for.

## Alternatives considered
- **LangSmith:** native to LangGraph, but the free tier is smaller and it's less
  OpenTelemetry-centric.
- **Plain OpenTelemetry to CloudWatch, Azure Monitor or Cloud Trace:** vendor-neutral and works
  on every target, but no LLM-specific views (token cost, generations).
- **Arize Phoenix:** open source and self-hosted, but it's a server to run.
