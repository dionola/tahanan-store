# Webhooks and job queues

## What it is
- **Webhook:** a provider (Meta, PayMongo, Lalamove) calls your URL when something happens.
  You must verify that the call is genuine (a signature), answer quickly, and expect duplicates
  and retries.
- **Job queue:** a list of work for a separate worker. The webhook adds a job and returns; the
  worker does the slow part (model calls, sending messages) with retries.

## Why it's used here
- Model replies take seconds. Meta wants a fast 200 and redelivers otherwise.
- With a queue, a slow or failed agent call doesn't lose the message. Retries are safe because
  every step is keyed by the Meta message id (idempotent).

## Key ideas
- **Verify, then trust.** Use an HMAC over the raw body, compared in constant time.
- **Dedupe** on the provider's event id.
- **At least once:** design every step so that doing it twice is harmless.
- **Leases and backoff:** a claimed job is hidden for a while, comes back if the worker dies,
  and waits longer after each failure.
- **Dead-letter queue:** after N tries, park the job for a person to inspect.

## Alternatives
- Postgres: pg-boss, Graphile Worker, Payload Jobs.
- Others: Redis/BullMQ, RabbitMQ, Kafka.
- Managed: SQS, Azure Storage Queue / Service Bus, Pub/Sub, Cloud Tasks.

## Cloud equivalents
| | AWS | Azure | GCP |
|---|---|---|---|
| Queue | SQS (+ DLQ via redrive) | Storage Queue / Service Bus (dead-letter) | Pub/Sub (dead-letter topic) / Cloud Tasks |
| Consumer | Lambda event source mapping (partial batch failures) | Functions queue trigger / Container Apps jobs (KEDA) | Cloud Run push subscription |

## AIP-C01 domain
- **Implementation and integration:** event-driven integration of GenAI into applications,
  and asynchronous processing.

## Interview questions
1. **Why not call the model inside the webhook?**
   - It's slow, the provider may time out and redeliver, and a failure loses the message.
   - Acknowledge fast, then process asynchronously.
2. **How do you make retries safe?**
   - Key every side effect by the event id: store the inbound message once and the reply once.
   - On retry, re-send the stored reply instead of generating a new one.
3. **What does `FOR UPDATE SKIP LOCKED` do?**
   - Concurrent workers each grab different rows without blocking each other.
   - That makes a plain Postgres table a safe work queue.
4. **What is a partial batch failure in SQS + Lambda?**
   - The function returns only the failed message ids, so successful ones aren't redelivered.
5. **Why compare the PayMongo `te` vs `li` signature by mode?**
   - Test and live webhooks are separate. Accepting either lets a test-mode signature be
     accepted by a live endpoint.
