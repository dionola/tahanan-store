# ADR 0006 — Meta webhooks with conversation takeover

**Status:** accepted

## Context

Messenger and Instagram DMs arrive through Meta webhooks. Deliveries retry, can arrive out
of order, and staff need to take over a conversation without the bot talking over them.

## Decision

- Verify `X-Hub-Signature-256` against `META_APP_SECRET` on every POST.
- Deduplicate by Meta message id in `webhook-events`.
- Store the transcript in a staff-only `conversations` collection.
- Let the conversation status decide automation: `open` calls the agent, `handoff` records
  inbound messages only.
- Write the outbound message before calling the Graph API; a send failure is visible and
  recoverable.
- Local runs log sends when no Page token exists; the same handler uses the Graph API when
  configured.

Production replaces the synchronous local processing with API Gateway → SQS → worker so
bursts are buffered and retried.

## Consequences

- Human takeover is a state change, not a separate bot toggle.
- Conversations are auditable in the same admin as orders.
- The local CMS webhook is a reference implementation; the SQS hop is infrastructure, not a
  business-logic fork.
