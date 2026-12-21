# Architecture

## Core

```mermaid
flowchart LR
  subgraph Browser
    S[Storefront<br/>React + Vite]
    A[Payload Admin<br/>/admin]
  end

  S -->|REST + HttpOnly cookies| C[Payload CMS<br/>Next.js :3000]
  A --> C
  C --> DB[(PostgreSQL<br/>+ pgvector)]
  C --> BLOB[S3<br/>media adapter]
  C --> AUDIT[(audit_logs)]
```

The CMS owns every write. The storefront reads public collections through Payload's REST
API and uses custom `/api/store/*` endpoints for carts, wishlists and customer sessions.
Admin users authenticate with Payload; customers use a separate signed cookie issued after
Google credential verification.

## With agent and channels

```mermaid
flowchart LR
  S[Storefront] -->|REST| C[Payload CMS]
  A[Payload Admin] --> C
  W[Web chat] -->|SSE| F[Agent Lambda<br/>FastAPI + LangGraph]
  M[Messenger / Instagram] --> API[API Gateway] --> Q[SQS] --> H[Webhook worker] --> F
  F --> B[Bedrock<br/>Claude + Titan]
  F --> L[Langfuse]
  F -->|tools| C
  F -->|retrieval read| DB[(Postgres<br/>+ pgvector)]
  C --> DB
  C --> PM[PayMongo / Stripe / Lalamove]
  C --> E[SQS embed jobs] --> EW[Embed worker] --> B
  C --> R[Resend email]
```

## Boundaries and why

| Boundary | Rule | Reason |
| --- | --- | --- |
| Storefront → CMS | REST only, no direct DB | Keeps validation, hooks, access control and audit in one place. |
| Agent → CMS | Internal API for business writes; direct read of `content_chunks` | Retrieval is read-heavy and latency-sensitive; orders/carts must preserve CMS invariants. |
| Payments | `PaymentProvider` interface | PayMongo primary, Stripe secondary, COD fallback; webhook handlers stay provider-agnostic. |
| Delivery | `ShippingProvider` interface | Lalamove quotes plus flat-rate fallback. |
| Admin | Payload auth + role access functions | One admin surface; no custom admin bundle in the storefront. |
| Customer auth | Google credential → CMS-signed session cookie | Avoids Cognito and password storage while keeping guest checkout. |
| Money | Integer centavos, VAT-inclusive | No floating-point drift; PHP has two decimals. |

## Data ownership

Payload migrations own the schema. Phase 3 adds a reviewed SQL migration for the vector
extension, `content_chunks` and its HNSW index; Payload will not manage that table. The
agent only reads it.

## Deployment

The demo target is AWS serverless (`deploy/aws`, [ADR 0014](adr/0014-aws-deploy.md)):

| Part | Service |
| --- | --- |
| Storefront | S3 + CloudFront (static) |
| CMS (Payload on Next.js) | Lambda container behind CloudFront |
| Agent | Lambda container (FastAPI + LangGraph, streaming function URL) |
| Database | Aurora PostgreSQL Serverless v2 (0-2 ACU, pauses) |
| Semantic search | S3 Vectors (or pgvector locally) |
| Model | Amazon Bedrock + guardrail |
| Media | S3 |
| Meta replies / jobs | SQS + consumer Lambda; EventBridge Scheduler daily job |

Local development uses Postgres + pgvector and the deterministic mock model. The catalog stores
image URLs rather than binaries; the storefront requests them through `/api/store/image`, an
allowlisted proxy that avoids browser opaque-response blocking and adds CDN caching.

## Runtime choices

- **CloudFront + S3** serve the Vite storefront; **Lambda** hosts the Next/Payload CMS and the agent.
- **SQS** buffers Meta webhooks so bursts are retried; **EventBridge Scheduler** runs the daily job.
- **Aurora Serverless v2** gives Postgres that pauses when idle; **S3 Vectors** holds the vectors.
- **Langfuse** (traces, token cost) and **Sentry** (exceptions) are optional.

See `docs/adr/` for the decision records.
