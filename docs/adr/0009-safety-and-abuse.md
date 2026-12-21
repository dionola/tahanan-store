# ADR 0009: Safety layers, price/stock verifier and lean abuse protection

**Status:** accepted (2026-12-06)

## Context
The model can now call tools and write its own answers (ADR 0008). The prompt asks for:
- each target's provider safety layer behind one interface;
- the existing card/OTP checks;
- a verifier so every price and stock figure appears in tool results;
- rate limits per IP + session on **every** chat path, stored in Postgres;
- Turnstile at chat session start;
- a daily budget (US$1) and a kill switch.

There's no Redis, WAF or always-on extra.

## Decision
**Order of checks per turn.** None of these calls the model.
1. Kill switch.
2. Daily budget.
3. Rate limits.
4. Local input checks.
5. The provider input checker.

The graph runs only after all five pass. A refusal comes back as a normal assistant
message with `done.stop` set (`kill_switch`, `budget`, `rate_limit`, `blocked`, `safety`). The
Meta webhook can then send it as-is instead of treating it as an outage.

**Safety, one interface, per-provider plumbing.**

| Target | Input | Output |
|---|---|---|
| AWS (Bedrock) | Guardrail inside the Converse call, on the shopper's latest message only (`guardContent`) | Same guardrail, `streamProcessingMode: sync` |
| Azure | Content Safety Prompt Shields + text analysis (`SAFETY_PROVIDER=azure_content_safety`) | Azure OpenAI's built-in content filter |
| GCP | Vertex safety settings in the model call | Same |
| All | Card/OTP/injection checks (English + Tagalog/Taglish) | Card check + price/stock verifier |

- A provider block shows up as a stop reason: `guardrail_intervened`, `content_filtered`,
  `content_filter` or `safety`. The agent drops any held text and sends a safe reply.
- Provider input checkers fail **open**. The local checks and the model-side filter still apply,
  and the failure is counted.

**Verifier.**
- Text is released one sentence at a time.
- A sentence may contain a ₱ amount or a stock count ("3 left", "5 natitira") only if that
  number appears in a tool result the model was given, or in the shopper's own message.
- Otherwise the sentence is replaced with "I couldn't confirm that figure…" before the shopper
  sees it. Only verified text is stored in memory, so the model doesn't learn its own mistake.

**Abuse protection in Postgres (schema `agent`).**
- `rate_limits` uses fixed windows:
  - per IP: 20/min;
  - per user thread: 8/min and 150/day.
- Trusted server callers (the Meta webhook, using the service token) skip the IP limit, because
  every Meta user shares the CMS's IP. Channel identities (Messenger/IG) are accepted *only* from
  trusted callers.
- `ai_usage_daily` stores tokens and US$ per feature per Manila day. Cost comes from the
  configured per-million-token prices. Chat stops for the day at `DAILY_BUDGET_USD` (1.0).
  - One turn can overshoot by at most its own token cap (≈ US$0.003 at Haiku prices).
- `flags.chat_disabled` or `AGENT_KILL_SWITCH=true` turns chat off. The flag is cached for 30 s.

**Turnstile** at `POST /api/store/chat/session` only:
- interaction-only widget, action `chat`;
- server-side `siteverify` checks success, action and optional hostnames;
- skipped when no secret is set, except in production, where chat is refused unless
  `TURNSTILE_DISABLED=true`.

## Alternatives considered
- **Redis/Upstash for counters:** faster, but another service and bill. Postgres is already there.
- **WAF rate rules:** per-IP only, can't see chat sessions, and costs money on every cloud.
- **Moderating every streamed sentence with the provider API:** per-call minimum billing (Bedrock
  bills in 1,000-character units), so many small calls cost more than the model.
- **Rewriting a wrong price instead of replacing the sentence:** risks inventing a different wrong
  number.

## Consequences
- Answers stream a sentence at a time, not a token at a time.
- The verifier only knows digits. "Three left" in words isn't checked, and neither is "in stock"
  vs "out of stock" (tool results drive those, and the prompt forbids guessing).
- Prices must be configured for each model, or the budget sees $0 spend.
