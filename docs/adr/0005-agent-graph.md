# ADR 0005 — LangGraph agent with deterministic routing

**Status:** superseded by ADR 0008 (v2): the model now chooses tools; the keyword router is only a test double.

## Context

The chat assistant needs intent routing, tools, policy retrieval, guardrails and human
handoff. A single LLM prompt would hide these failure modes and make evals non-specific.

## Decision

Use an explicit LangGraph:

```
guardrail → router → (browse | faq | order_status | handoff) → tools → answer
```

- Router is rule-based locally; it is testable and cheap.
- Tools are the only source of prices, stock, order status and policy text.
- RAG returns citations and confidence; low confidence becomes a handoff.
- Claude on Bedrock is optional for phrasing; the template path works without credentials.
- Web chat streams SSE; Messenger/Instagram share the same `/chat/sync` core.

## Alternatives considered

- **One-shot prompt with tools.** Harder to test each intent and guardrail.
- **Hosted agent platform.** Less control over citations, cost and local operation.
- **LLM-only router.** Adds nondeterminism before the first tool call; can be layered later.

## Consequences

- Tool-choice and RAG evals are meaningful and versioned.
- The model cannot invent a price because templates read tool output.
- The local fallback is less fluent than Claude; enabling Bedrock is a configuration change,
  not a rewrite.
