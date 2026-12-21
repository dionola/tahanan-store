# Tahanan: AI-assisted e-commerce storefront

[![CI](https://github.com/dionola/tahanan-store/actions/workflows/ci.yml/badge.svg)](https://github.com/dionola/tahanan-store/actions/workflows/ci.yml)

Tahanan is a Philippine home-goods shop built as a full-stack reference project: a React
storefront, a Payload CMS commerce backend, and a LangGraph shopping assistant that can search the
catalog, answer policy questions from a knowledge base and manage orders. It runs locally with no
cloud account (deterministic mock model, local Postgres) and deploys to AWS serverless with CDK.

> **Status.** The code is tested and a demo has been deployed to AWS (CloudFront, Lambda, Aurora,
> S3 Vectors, Bedrock) with mock payments. Real payment, Meta channel and Google sign-in
> credentials have never been exercised. See [Limitations](#limitations).

## Architecture

```
                   +-------------------+        +--------------------------+
 browser --------> | Storefront (SPA)  | -----> | Payload CMS (Next.js)    |---> Postgres
 (React + Vite)    | S3 + CloudFront   |  REST  |  catalog, carts, orders, |     (+ pgvector)
                   +-------------------+        |  payments, knowledge base|---> S3 Vectors (search)
        |                                       +-------------^------------+
        | SSE (chat)                                          | signed service calls
        v                                                     | (identity from the CMS, never the model)
 +----------------------------+  tools   +-------------------+------+
 | Agent (FastAPI + LangGraph)| -------> | search, product, stock,    |
 |  guardrails, budgets,      |          | cart, checkout, orders     |
 |  rate limits, memory       |          | (status/cancel/address/    |
 +--------------+-------------+          |  reorder), FAQ, handoff    |
                |                        +----------------------------+
                v
        LLM provider (Bedrock; OpenAI/Azure/Vertex adapters; mock for tests)
```

| Directory | What |
|---|---|
| `client/` | React 19 + Vite storefront, chat widget with product and order cards |
| `cms/` | Payload CMS 3 on Next.js: collections, checkout, payments (mock + PayMongo), search, agent API |
| `agent/` | FastAPI + LangGraph assistant: tools, safety layer, evals |
| `deploy/aws/` | AWS CDK app (Budget, Data, Agent, Web stacks) and runbook |
| `e2e/` | Playwright tests, including axe accessibility checks |
| `evals/` | Search and agent eval datasets and committed results |
| `docs/` | Architecture, ADRs, decision log, quality report, learning notes |

## Features

- **Storefront:** catalog with filters and Taglish-tolerant search, product pages, reviews, wishlist, cart, guest and signed-in checkout (COD and a mock online payment), order tracking, FAQ, shipping and returns pages.
- **Search:** hybrid full-text + trigram + vector search. Vector store is pgvector locally or Amazon S3 Vectors in AWS; embeddings are a local hash model (tests) or Cohere Embed Multilingual v3 on Bedrock.
- **Assistant:** a model-driven tool-calling agent. Products are shown as image cards with price, stock and links; order lookups render as order cards.
- **Order self-service:** look up an order, cancel it, change the shipping address or re-order. Changes are two-step: the tool returns a preview and the CMS applies it only after an explicit confirmation from the shopper's own session.
- **Knowledge base:** returns, shipping, payment and FAQ content lives in CMS collections, is indexed, and answers cite their source page. Below a confidence threshold the assistant says it is unsure and offers a human.
- **Safety:** card/OTP/prompt-injection checks, Bedrock guardrail, a verifier that rewrites any price or stock figure not present in a tool result, Postgres rate limits, a daily spend cap and a kill switch.
- **Admin:** Payload admin for catalog, orders, refunds, promos, reviews, policies, FAQs and audit logs.
- **Channels:** signed Meta (Messenger/Instagram) webhook handling with a queue and worker (tested with fakes only).

## Local development

Prerequisites: Node 22, pnpm 10.27, Python 3.12 with [uv](https://docs.astral.sh/uv/), Postgres 17+ with pgvector (`docker run -p 5432:5432 -e POSTGRES_PASSWORD=postgres pgvector/pgvector:pg17`).

```bash
pnpm install --frozen-lockfile
cp cms/.env.example cms/.env && cp client/.env.example client/.env && cp agent/.env.example agent/.env
# edit the .env files (DATABASE_URL, generate secrets with `openssl rand -hex 32`); see docs/setup.md
pnpm --dir cms migrate && pnpm --dir cms import:fixture && pnpm seed && pnpm --dir cms search:index
(cd agent && uv sync --locked --extra dev)

pnpm dev:cms       # http://localhost:3000 (admin at /admin)
pnpm dev:agent     # http://localhost:8002
pnpm dev:client    # http://localhost:5173
```

The agent defaults to `LLM_PROVIDER=mock`, a deterministic stand-in used by tests and CI. Real
providers are configured with `LLM_PROVIDER`/`LLM_MODEL` (see `agent/.env.example`).
Mock sign-in and mock payments are available locally only (`ALLOW_MOCK_AUTH`, `ALLOW_MOCK_PAYMENTS`).

## Tests and quality gates

```bash
pnpm lint && pnpm typecheck && pnpm test      # client, cms, deploy/aws
cd agent && uv run ruff check app tests && uv run ruff format --check app tests \
  && uv run mypy --config-file mypy.ini app && uv run pytest --cov=app --cov-fail-under=90
pnpm test:e2e                                  # Playwright (needs the stack running, see docs/setup.md)
```

Every gate, its command and its latest result: [docs/QUALITY.md](docs/QUALITY.md). CI
([.github/workflows/ci.yml](.github/workflows/ci.yml)) runs them plus gitleaks, Semgrep, `pnpm audit`,
`pip-audit` and Trivy.

## Deploy (AWS)

`deploy/aws` is a CDK app: CloudFront + S3 storefront, CMS and agent as Lambda containers,
Aurora Serverless v2 that pauses when idle, S3 Vectors, SQS, Bedrock with a guardrail, and a budget
alarm. Follow [deploy/aws/README.md](deploy/aws/README.md); the demo path is in
[docs/deploy/aws-demo.md](docs/deploy/aws-demo.md).

**Demo switches.** `DEMO_MODE`, `ALLOW_MOCK_AUTH`, `ALLOW_MOCK_PAYMENTS` and `TURNSTILE_DISABLED` exist so a
public demo can run without payment, Google and Turnstile keys. They default to off in code, and the CDK
sets them only when you deploy with `-c demoMode=true`. Never use that flag for a real shop.

## Limitations

- No real payment provider, Google sign-in, Turnstile or Meta app has been connected; those paths are tested against mocks or signed fixtures.
- The catalog is a recovered fixture of H&M-sourced products whose images are proxied from the source CDN; a real shop would host its own images.
- The demo database is internet-reachable (TLS-only, no NAT or proxy, to stay near zero cost). CMS secrets are Lambda environment variables. There is no WAF, CloudFront logging or CloudFront response-headers policy in the stack.
- Lambda function URLs are public by design (the browser streams chat directly); abuse protection is in the application layer.
- Real-model eval floors are not established; committed eval numbers use the mock model and hash embeddings. Some e2e chat assertions match the mock model's wording.
- No manual screen-reader pass has been done; automated axe checks only.
- Alternative cloud targets (Azure, GCP, Vercel) were explored and removed; some provider adapters for them remain in the code, unused by the AWS deploy.

## Documentation

[Setup](docs/setup.md) | [Architecture](docs/architecture.md) | [Decisions](docs/DECISIONS.md) | [ADRs](docs/adr/) |
[Quality report](docs/QUALITY.md) | [Evals](evals/README.md) | [Security policy](SECURITY.md) | [Channels verification](docs/channels/verified.md)
