# AWS deploy (CDK) runbook

Serverless, scale-to-zero stack in `ap-southeast-1`:

```
 browser ──► CloudFront ─┬─ /            S3 (storefront, static, Origin Access Control)
                         ├─ /api /admin  Lambda container: Payload CMS on Next.js (function URL)
                         └─ /mirror/*    S3 (catalog photos)
 browser ──► agent Lambda (container, FastAPI + LangGraph, streaming function URL) ──► Bedrock + guardrail
 CMS / agent ──► Aurora PostgreSQL Serverless v2 (0-2 ACU, pauses) + S3 Vectors (semantic search)
 Meta webhooks ──► SQS (+DLQ) ──► consumer Lambda ──► CMS;  EventBridge Scheduler ──► daily job Lambda
```

Design notes: [ADR 0014](../../docs/adr/0014-aws-deploy.md). Demo specifics: [docs/deploy/aws-demo.md](../../docs/deploy/aws-demo.md).

> **Approval first.** Every `make deploy-*` / `make destroy` creates, changes or deletes cloud
> resources and costs money. Nothing in CI deploys.

## Stacks
| Stack | What |
|---|---|
| `Tahanan-Budget` | Monthly budget (default US$10), e-mails at 50 % / 80 % actual and 100 % forecast. Deploy first. |
| `Tahanan-Data` | VPC (public subnets, **no NAT**), Aurora PG 17 Serverless v2 (0-2 ACU, pause after 5 min), TLS forced, deletion protection. |
| `Tahanan-Agent` | Agent Lambda (arm64 container, Lambda Web Adapter, `response_stream`), Bedrock guardrail, SQS + DLQ, consumer and daily-job Lambdas, 3 alarms. |
| `Tahanan-Web` | S3 storefront + S3 media + S3 Vectors bucket/index, CMS Lambda container, CloudFront. |

The stack/SSM prefix is the CDK context `prefix` (default `tahanan`). A demo that was deployed
earlier under the old prefix keeps working with `-c prefix=dionola`.

## Context flags (`-c key=value`)
| Flag | Default | Meaning |
|---|---|---|
| `budgetEmail` | required | Budget alert recipient |
| `demoMode` | `false` | **Demo only.** Enables mock payments, demo sign-in and disables Turnstile on the CMS. Never set it for a real shop. |
| `publicUrl` | placeholder | Public site URL (CMS CORS/redirects) |
| `llmModel`, `foundationModel` | Claude Haiku 5.5 global profile | Bedrock inference profile / model for the agent (IAM is scoped to exactly these) |
| `llmPriceInputPerMtok`, `llmPriceOutputPerMtok` | see `lib/config.ts` | Used for the agent's daily spend cap; check current Bedrock prices |
| `guardedRoles`, `guardPercent` | none, 90 | Comma list of existing Lambda role names the budget action may deny Bedrock/Transcribe on, and the % of actual spend that triggers it. No action is created without `guardedRoles` (see `SECURITY.md`) |
| `agentDailyBudgetUsd` | `0.25` | Whole-shop daily model spend cap enforced by the agent |
| `monthlyBudgetUsd`, `auroraMaxAcu`, `agentReservedConcurrency`, `region`, `prefix` | see `lib/config.ts` | |

## Prerequisites
AWS CLI v2 with credentials, `cdk bootstrap` once, Bedrock model access (the chat model and
Cohere Embed Multilingual v3), Docker with buildx (arm64 images), `psql`, `openssl`, Node 22, pnpm 10.

## Deploy (in order)
```bash
cd deploy/aws
export BUDGET_EMAIL=you@example.com
make deploy-budget                       # 1
aws ssm put-parameter --type SecureString --name /tahanan/data/db_admin_password \
  --value "$(openssl rand -hex 24)"      # the database admin password; use your own prefix
make deploy-data                         # 2  (~10 min)
export CMS_DB_PASSWORD=$(openssl rand -hex 24) AGENT_DB_PASSWORD=$(openssl rand -hex 24)
psql "host=<DbEndpoint> dbname=phcommerce user=<prefix>_admin sslmode=verify-full sslrootcert=<rds-ca.pem>" \
  -v cms_password="$CMS_DB_PASSWORD" -v agent_password="$AGENT_DB_PASSWORD" -f sql/roles.sql   # 3
DB_HOST=<DbEndpoint> ./scripts/secrets.sh   # 4  SecureString parameters (keeps existing ones)
make deploy-agent                        # 5
pnpm --filter client build               # 6  with VITE_CMS_URL / VITE_AGENT_URL set
# CMS env vars (DATABASE_URL, PAYLOAD_SECRET, CUSTOMER_SESSION_SECRET, CHAT_IDENTITY_SECRET,
# AGENT_SERVICE_TOKEN, JOBS_SECRET) are read from the shell and set on the CMS Lambda.
make deploy-web PUBLIC_URL=https://<site>   # 7  add DEMO=true ONLY for the public demo
CMS_URL=... CLIENT_URL=... AGENT_URL=... make smoke   # 8
```
Then run migrations, seed/import and `search:reindex` from a machine that can reach the DB (see the demo doc).

## Cold starts
Aurora resumes in ~15 s after a pause (30 s+ after a day); the shallow `/api/health` never wakes it.
The first request to each Lambda includes image start; the agent also reads SSM.

## Security notes
- Function URLs use `authType: NONE` (browsers call them directly, CloudFront sits in front of the CMS).
  Protection is in the apps: signed chat identity, Turnstile (production), rate limits, daily budget, kill switch.
- Aurora has a public, TLS-only endpoint (no NAT/proxy to keep idle cost near zero): long random
  passwords, least-privilege roles (`sql/roles.sql`), RDS CA verification in clients.
- Secrets are SSM SecureStrings (agent) and Lambda environment variables (CMS) in this demo
  design; Secrets Manager or runtime SSM reads are the production upgrade.

## Teardown
`make destroy` removes Web and Agent. Data is kept (deletion protection); disable it, then
`cdk destroy Tahanan-Data` (a final snapshot is kept). Check Cost Explorer afterwards.
