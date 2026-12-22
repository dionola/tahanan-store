# Tahanan: AI-assisted e-commerce storefront

[![CI](https://github.com/dionola/tahanan-store/actions/workflows/ci.yml/badge.svg)](https://github.com/dionola/tahanan-store/actions/workflows/ci.yml)

**[Case study with recordings](https://portfolio.dionola.com/ecommerce/index.html)** | Live demo on request

Tahanan is a Philippine home-goods shop built as a full-stack reference project: a React
storefront, a Payload CMS commerce backend, and a LangGraph shopping assistant that can search the
catalog, answer policy questions from a knowledge base and manage orders. It runs locally with no
cloud account (deterministic mock model, local Postgres) and deploys to AWS serverless with CDK.

**Built with** React 19, Vite and TypeScript; Payload CMS 3 on Next.js; Python, FastAPI and LangGraph; Amazon Bedrock
(Nova 2 Lite, Cohere Embed, Guardrails); S3 Vectors; Aurora Serverless v2; Lambda and CloudFront; Stripe; AWS CDK.

| Measured on the live models | First version | Now |
|---|---|---|
| Search puts the right product in the top 5 (94 queries) | 87% | **99%** |
| Assistant handles the question correctly (32 questions) | 68% | **97%** |
| Citation accuracy | 85% | **96%** |
| Picks the right tool (36 turns) | 86% | **94%** |

Search was measured on 2026-12-22, just before 12 sample products were archived. The assistant was measured before color
variants were added. Method and caveats: [docs/QUALITY.md](docs/QUALITY.md).

## Live demo

The demo is switched off between reviews to save cost. [Email me](mailto:stephen@dionola.com) and I will turn it on.

**https://ecommerce.dionola.com** (also served at https://d2khcqbozqwq7.cloudfront.net, static pages only).
Try the shopping assistant (bottom right), search in your own words ("green lamp", "something soft to dry off with"),
filter by department, type and color, and check out as a guest. Online payment runs in
**test mode**: card checkout goes through Stripe's hosted page with the test card `4242 4242 4242 4242`, and
the demo also offers a mock GCash and cash on delivery. No real money moves. Demo video: [docs/assets/assistant.mp4](docs/assets/assistant.mp4) (30 seconds).

| | |
|---|---|
| ![Home](docs/assets/home.jpg) | ![Catalog](docs/assets/catalog.jpg) |
| ![Product](docs/assets/product.jpg) | ![Assistant](docs/assets/chat.jpg) |
| ![Admin](docs/assets/admin.jpg) | |

> **Status.** The code is tested and deployed to AWS (CloudFront, Lambda, Aurora, S3 Vectors, Bedrock).
> Stripe test-mode checkout is verified end to end on the live site (hosted Checkout, server-side
> verification on return, webhook, and a cancel that issues a real Stripe refund). PayMongo is a test-mode
> adapter only; live PayMongo settlement (needs business approval) and the Meta channels are not done. See [TODO.md](TODO.md) and [Limitations](#limitations).

## Architecture

```
                   +-------------------+        +--------------------------+
 browser --------> | Storefront (SPA)  | -----> | Payload CMS (Next.js)    |---> Postgres
 (React + Vite)    | S3 + CloudFront   |  REST  |  catalog, carts, orders, |     (keyword + typo search)
                   +-------------------+        |  payments, knowledge base|---> S3 Vectors (meaning)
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
| `cms/` | Payload CMS 3 on Next.js: collections, checkout, payments (Stripe, PayMongo, mock), search, agent API |
| `agent/` | FastAPI + LangGraph assistant: tools, safety layer, evals |
| `deploy/aws/` | AWS CDK app (Budget, Data, Agent, Web stacks) and runbook |
| `e2e/` | Playwright tests, including axe accessibility checks |
| `evals/` | Search and agent eval datasets and committed results |
| `docs/` | Architecture, ADRs, decision log, quality report, learning notes |

## Features

- **Storefront:** 300 products in 800+ colors, where each color is a variant with its own photos and stock; department, type, color, price and stock filters (counts, URL-synced); search with Nova 2 Lite query rewriting that also understands Taglish; product pages, reviews, wishlist, cart, guest and signed-in checkout (cash on delivery, Stripe or PayMongo test mode, demo mock), order tracking, FAQ, shipping and returns pages.
- **Search:** hybrid full-text + trigram + vector search. Vectors live in one place: Amazon S3 Vectors on AWS, or pgvector when running locally, never both; embeddings are a local hash model (tests) or Cohere Embed Multilingual v3 on Bedrock.
- **Assistant:** a model-driven tool-calling agent. Products are shown as image cards with price, stock and links; order lookups render as order cards.
- **Order self-service:** look up an order, cancel it, change the shipping address or re-order. Changes are two-step: the tool returns a preview and the CMS applies it only after an explicit confirmation from the shopper's own session.
- **Knowledge base:** returns, shipping, payment and FAQ content lives in CMS collections, is indexed, and answers cite their source page. Below a confidence threshold the assistant says it is unsure and offers a human.
- **Safety:** card/OTP/prompt-injection checks, Bedrock guardrail, a verifier that rewrites any price or stock figure not present in a tool result, Postgres rate limits (20 requests per minute per IP, 8 per minute and 150 per day per chat session), a daily model budget of $0.25 and a kill switch. Search has its own cap of 500 AI searches a day, after which it runs on keywords and typo matching.
- **Monthly AI budget:** every paid call is priced and added to one ledger for the whole store. The owner sees the total and sets the limit on the admin dashboard ($3.00 by default). At the limit the assistant switches off and search matches words only, until next month or a higher limit ([ADR 0016](docs/adr/0016-monthly-ai-budget.md)). As the outer guard, an AWS Budgets action attaches a deny policy to the Lambda roles at 90% of the $10 monthly budget.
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
Mock sign-in and mock payments are off unless `ALLOW_MOCK_AUTH` and `ALLOW_MOCK_PAYMENTS` are set. The public demo turns them on, and each visitor gets a private demo account.

## Payments

`PAYMENTS_PROVIDER` (`auto` | `mock` | `stripe` | `paymongo`) and the keys decide what checkout offers. Stripe and
PayMongo use their hosted checkout pages: the order is created, the shopper is redirected, and on return the
server asks the provider whether the session is paid (webhooks, signature-verified, are a second path, not a
requirement). Cancelling a paid order refunds it through the provider; an unpaid one expires the session.
Test keys work everywhere; live keys are refused in demo mode. Keys live in SSM SecureStrings
([setup](docs/deploy/aws-demo.md#payment-providers-stripe-and-paymongo-test-mode)), never in the repo or the
function environment. Locally, set `STRIPE_SECRET_KEY` / `PAYMONGO_SECRET_KEY` in `cms/.env`.

## Tests and quality gates

```bash
pnpm lint && pnpm typecheck && pnpm test      # client, cms, deploy/aws
cd agent && uv run ruff check app tests && uv run ruff format --check app tests \
  && uv run mypy --config-file mypy.ini app && uv run pytest --cov=app --cov-fail-under=90
pnpm test:e2e                                  # Playwright (needs the stack running, see docs/setup.md)
pnpm smoke                                     # black-box checks against the live demo (SMOKE_URL to override)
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

- Stripe test mode is verified against the real sandbox (`e2e/stripe-checkout.spec.ts`, run only with `E2E_STRIPE=1`); no real money has moved. PayMongo is implemented and unit-tested with fakes only, and live settlement needs business approval. Google sign-in, Turnstile and a Meta app have never been connected.
- The catalog is a recovered fixture of H&M-sourced products whose images are proxied from the source CDN; a real shop would host its own images.
- The demo database is internet-reachable (TLS-only, no NAT or proxy, to stay near zero cost). CMS secrets are Lambda environment variables. There is no WAF, CloudFront logging or CloudFront response-headers policy in the stack.
- Lambda function URLs are public by design (the browser streams chat directly); abuse protection is in the application layer.
- The evaluation harness for search and the agent lives in `evals/` and [docs/QUALITY.md](docs/QUALITY.md). CI evals use the mock model.
- No manual screen-reader pass has been done; automated axe checks only.
- Alternative cloud targets (Azure, GCP, Vercel) were explored and removed; some provider adapters for them remain in the code, unused by the AWS deploy.

## Documentation

[Setup](docs/setup.md) | [Architecture](docs/architecture.md) | [Decisions](docs/DECISIONS.md) | [ADRs](docs/adr/) |
[TODO](TODO.md) | [Quality report](docs/QUALITY.md) | [Evals](evals/README.md) | [Security policy](SECURITY.md) | [Channels verification](docs/channels/verified.md)
