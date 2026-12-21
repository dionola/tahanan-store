# Observability: traces (Langfuse/OpenTelemetry) and errors (Sentry)

## What it is
- A **trace** is the story of one request: a tree of timed **spans**. Here: chat turn →
  admission checks → model call → tool calls → model call.
- **OpenTelemetry** is the vendor-neutral standard for producing traces.
- **Langfuse** is an LLM-focused backend that stores OpenTelemetry traces and shows tokens,
  costs and generations.
- **Sentry** collects errors with stack traces and groups them into issues.

## Why it's used here
- When a shopper says "the assistant broke", the trace id they or the logs quote leads straight
  to the Langfuse trace (what the model and tools did) and the Sentry event (the exception).
- Both have free tiers that cover a demo.

## Privacy choices
- Chat text isn't sent by default.
- Emails, phone numbers and card numbers are masked before export.
- Sentry gets no request bodies, user info or local variables.

## Alternatives
LangSmith, Arize Phoenix, Helicone, Datadog LLM Observability, and OpenTelemetry straight to a
cloud backend. For errors: Rollbar, Bugsnag, or cloud error reporting.

## Cloud equivalents
| | AWS | Azure | GCP |
|---|---|---|---|
| Traces | X-Ray / CloudWatch Application Signals (OTel) | Application Insights (Azure Monitor OTel distro) | Cloud Trace |
| Errors | CloudWatch Logs + alarms | Application Insights exceptions | Error Reporting |
| GenAI-specific | Bedrock model invocation logging, AgentCore observability | Foundry tracing | Vertex AI logging |

## AIP-C01 domain
- **Operational efficiency and monitoring:** tracing, logging, token/cost metrics.
- **Security and governance:** PII masking before logs leave the system.

## Interview questions
1. **Why pass spans explicitly instead of using OpenTelemetry's current context?**
   - Async generators and task-based frameworks can switch context between attach and detach.
   - Explicit parents can't end up in the wrong place.
2. **What should never go into a trace?**
   - Secrets, raw card numbers, and personal data you don't need.
   - Default to metadata (timings, tool names, tokens) and opt in to content.
3. **Why both Langfuse and Sentry?**
   - Langfuse answers "what did the model do and what did it cost".
   - Sentry answers "what crashed and how often".
   - One shared trace id links them.
4. **How do you correlate across services?**
   - Generate one trace id per request, pass it in a header to downstream services, and log it
     everywhere.
   - In full OpenTelemetry, use the W3C `traceparent` header.
5. **How would you sample in production?**
   - Keep all error traces.
   - Sample successful ones by rate (or tail-sample on latency and cost) to stay within quotas.
