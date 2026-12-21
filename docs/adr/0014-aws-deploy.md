# ADR 0014: AWS deploy: CloudFront + S3 + Lambda containers + Aurora Serverless v2 (0 ACU), SSM secrets

**Status:** accepted; deployed once as a public demo (see `docs/deploy/aws-demo.md`). It originally
specified Amplify Hosting for the storefront and CMS; that was replaced (D118).

## Context
The deploy had to be cheap when idle (a small shop), reproducible and testable in CI, and safe by
default: a budget before anything billable, least-privilege IAM, no secrets in git or in CDK output.

## Decisions
1. **Stacks:** `Budget` -> `Data` -> `Agent` -> `Web` in `deploy/aws/` (CDK, TypeScript). The budget is deployed first.
2. **Hosting:** the storefront is static files on S3 behind CloudFront (origin access control). The CMS
   (Payload on Next.js) is a Lambda container (arm64, Lambda Web Adapter) behind a function URL; the same
   CloudFront distribution routes `/api`, `/admin` and `/_next` to it. One origin, no CORS for the site.
3. **Aurora PostgreSQL 17 Serverless v2, 0-2 ACU, auto-pause after 5 min.** Resume takes about 15 s
   (30 s+ after a day). Idle cost is storage plus the admin secret.
4. **Public, TLS-only database endpoint.** Lambdas run outside a VPC and have no fixed egress IPs. Not
   chosen: NAT Gateway (about US$30+/month idle), RDS Proxy (minimum charge and keeps Aurora awake), Data
   API (Payload's adapter cannot use it). Mitigations: `rds.force_ssl=1`, certificate verification with the
   RDS CA, generated passwords, least-privilege roles (`sql/roles.sql`: the CMS owns the app schemas, the
   agent only its own `agent` schema). This is a demo trade-off, not a production recommendation.
5. **Keeping Aurora asleep:** tiny connection pools with a short idle timeout, server-side
   `idle_session_timeout`, a shallow `/api/health` (`?deep=1` for smoke tests), SQS instead of a polling worker,
   one daily job (03:00 Manila) for expired reservations and embedding jobs.
6. **Agent Lambda:** arm64 container on `python:3.12-slim` plus Lambda Web Adapter with
   `AWS_LWA_INVOKE_MODE=response_stream`; no secrets in the environment (loaded from SSM at cold start).
   The function URL uses `authType: NONE` because browsers stream from it directly; protection is in the
   app (signed chat identity from the CMS, Turnstile in production, Postgres rate limits, a daily budget,
   a kill switch).
7. **Bedrock:** IAM allows one inference profile, its foundation model (with a
   `bedrock:InferenceProfileArn` condition) and one guardrail; no wildcards. The model is a deploy-time
   choice (`-c llmModel`, `-c foundationModel`).
8. **Semantic search:** S3 Vectors (pay per use) with Cohere Embed Multilingual v3 (1024-d, cosine) for
   English, Tagalog and Taglish; pgvector remains the local/CI store (D119).
9. **Secrets:** agent secrets are SSM SecureStrings created by `scripts/secrets.sh` (CloudFormation cannot
   create them). CMS secrets are Lambda environment variables supplied from the deploy shell. This is
   visible to anyone who can read the function configuration; runtime SSM or Secrets Manager reads are the
   production upgrade.
10. **Demo switches:** mock payments, demo sign-in and disabled Turnstile are set only when deploying with
    `-c demoMode=true` (default false); a CDK test asserts the default (D122).
11. **CI:** `cdk synth` plus assertion tests (budget, scale to zero, no NAT/proxy, arm64, no secrets or
    reserved keys in env, IAM scope, streaming URL, SQS/DLQ/encryption, schedule, demo-switch defaults) and tests
    for the job Lambda. Nothing in CI deploys.

## Still open
- CloudFront response-headers policy (CSP, HSTS, frame options) is not in the stack yet; the storefront
  relies on the CSP meta tag.
- No WAF or CloudFront access logs; no custom domain.
- Bedrock and guardrail prices must be checked at deploy time and passed as context.
