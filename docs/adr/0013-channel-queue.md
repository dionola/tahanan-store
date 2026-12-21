# ADR 0013: Meta webhooks enqueue; a worker replies

**Status:** accepted (2026-12-06)

## Context
Audit #16 found four problems with the Meta webhook:
- It awaited the agent inside the request.
- It marked the event processed *before* replying, so a failure lost the message.
- It had no agent timeout.
- It sent the page token in the URL query on Graph v21.0, which is removed on 2027-01-21.

Prompt (I) asks for a fast ack, a queue adapter with a worker, the token in a header and a
Graph version check.

## Decision
- **Webhook** (`cms/src/channels/metaWebhook.ts`):
  - Verifies `X-Hub-Signature-256` and extracts shopper text messages (no echoes).
  - Records each message id in `webhook-events` (unique) with `processedAt` empty, then
    enqueues it and returns 200.
  - If enqueueing fails, the record is removed and the request fails, so Meta's retry isn't
    mistaken for a duplicate.
  - The verify-token comparison is now constant-time.
- **Queue interface** (`channels/queue.ts`):
  - `postgres` (default, `channels.jobs`, migration 20261206_channel_jobs): claims use
    `FOR UPDATE SKIP LOCKED` with a 120 s lease, so a crashed worker's job returns. Backoff is
    5/10/20/40 s; after 5 attempts the job is marked `dead` with the last error.
  - `sqs` (AWS): the webhook sends to the existing CDK `WebhookQueue`. A Lambda consumer runs
    `handleSqsBatch` and reports partial batch failures; the queue's redrive policy (5) moves
    poison messages to the DLQ. The SQS client is injected, because the AWS SDK isn't installed
    yet (D41).
  - `memory`: tests only.
- **Processor** (`channels/processor.ts`), idempotent by Meta message id:
  1. Record the inbound message once.
  2. If a person has taken over, stop.
  3. Otherwise ask the agent (service token, signed channel identity, 30 s timeout).
  4. Store the reply with id `reply:<mid>`, send it, then set `processedAt`.
  - A retry after a failed send re-sends the stored reply without a second agent call.
  - Agent failures retry. On the last attempt the shopper gets the "connecting you to a human"
    message and the conversation goes to handoff.
- **Send API** (`channels/graph.ts`):
  - `POST /{version}/me/messages` with `Authorization: Bearer <page token>` and
    `messaging_type: RESPONSE`.
  - `META_GRAPH_VERSION` defaults to v26.0. A removal table flags versions that are retiring
    (≤ 90 days) or removed; the worker warns at start.
- **Delivery semantics:** at least once. A crash between "sent" and "processed" can repeat a
  reply. Exactly-once would need Meta-side idempotency, which the Send API doesn't offer.

## Alternatives considered
- **Reply inside the webhook (v1):** simplest, but slow model calls risk Meta's timeout and
  redelivery, and failures are lost.
- **pg-boss / Graphile Worker:** good Postgres queues, but another dependency (and the pnpm
  release-age issue, D41) for about 60 lines of SQL.
- **Payload Jobs Queue:** built in, but tied to Payload's runner and less portable to SQS,
  Storage Queue or Pub/Sub.

## Consequences
- Locally and on targets without a managed queue, a worker process must run (`channels:worker`).
- On Azure and GCP the same interface gets Storage Queue / Pub/Sub adapters (Phases 12–13).
