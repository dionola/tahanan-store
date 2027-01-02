# AWS demo deploy (cheapest path)

CloudFront serves the static storefront (S3) and the CMS (Lambda container, function URL). The
agent is a separate Lambda container (Bedrock chat model + guardrail). Data is Aurora Serverless
v2 (0-2 ACU, pauses) in the CDK; the live demo uses Neon instead (below). Search vectors live in S3 Vectors (Cohere Embed Multilingual v3, 1024-d, cosine).

Stacks (ap-southeast-1): `Tahanan-Budget` (US$10/month e-mail alerts, plus an action that attaches a deny policy to the Lambda roles at 90% of the budget), `Tahanan-Data`,
`Tahanan-Agent`, `Tahanan-Web`. The first public demo was deployed under the earlier prefix
`dionola`; pass `-c prefix=dionola` to keep updating those stacks.

## Database: the live demo uses Neon (since 2027-01-02)
The public demo's Postgres is the Neon project `tahanan-store` (Singapore, free plan), not Aurora. Aurora's public
IPv4 address cost about $3.60 a month even when idle, and connections from the internet kept waking it.

- `/dionola/cms/database_url` (also the CMS Lambda's `DATABASE_URL`) and `/dionola/agent/database_url` hold the Neon URLs.
  Use the **direct** host, not `-pooler`: the apps set session options that a transaction pooler drops.
- CMS: `sslmode=verify-full` in the URL and an empty `DATABASE_SSL_CA_FILE` (the CDK sets it for non-RDS hosts).
  Agent: `sslmode=verify-full&sslrootcert=/etc/ssl/certs/ca-certificates.crt`.
- Free plan limits: 1 GB storage, 100 CU-hours and 5 GB egress a month; past them Neon pauses the database, it does not bill.

### Moving back to AWS
The old Aurora database was deleted on 2027-01-02. The CDK `Data` stack can recreate it (about $4 a month idle, more when
internet connections wake it). These steps have not been rehearsed end to end. Use a Postgres 17+ client.

1. Recreate it: `cdk deploy -e Dionola-Data -c prefix=dionola -c budgetEmail=...` (reads `/dionola/data/db_admin_password`).
   Note the `DbEndpoint` output.
2. Create the database users as `dionola_admin`. The existing data belongs to `dionola_*`, not `tahanan_*`:
   `sed 's/tahanan_/dionola_/g' deploy/aws/sql/roles.sql | psql "$ADMIN_URL" -v cms_password=... -v agent_password=...`,
   then `GRANT dionola_cms, dionola_agent TO CURRENT_USER WITH SET TRUE;`.
3. Stop the store (`~/Developer/demo.sh off`) and copy the **current** data from Neon, not the old backup:
   `pg_dump -Fc -f store.dump "$NEON_OWNER_URL"`. List it with `pg_restore -l store.dump > toc.txt`, delete the lines for
   `EXTENSION`, `SCHEMA - public` and `ACL - SCHEMA public`, then
   `pg_restore --exit-on-error -L toc.txt -d "$ADMIN_URL" store.dump`.
4. Point the apps at Aurora: update both SSM `database_url` parameters (formats in `deploy/aws/scripts/secrets.sh`), set the
   CMS Lambda's `DATABASE_URL` and remove its empty `DATABASE_SSL_CA_FILE`, and restart the agent Lambda.
5. Turn the store on and run the live smoke tests. Keep the Neon project until they pass.

## Demo switches (read this before deploying)
The demo has no payment provider and no Google sign-in, so the CMS has three opt-in switches:
`DEMO_MODE`, `ALLOW_MOCK_PAYMENTS` and `ALLOW_MOCK_AUTH` (plus `TURNSTILE_DISABLED`).

- In code they default to **off**; with `NODE_ENV=production` mock auth and mock payments also
  require `DEMO_MODE=true`, so setting only one flag does nothing.
- The CDK sets them **only** when you deploy with `-c demoMode=true` (`make deploy-web DEMO=true`).
  Without it the CMS gets `PAYMENTS_MODE=live` and none of the switches; a CDK test asserts this.
- A real shop must never use `demoMode`. It needs PayMongo credentials, Google sign-in and Turnstile keys.

## Deploy order
1. Create the SecureString `/<prefix>/data/db_admin_password`, `cdk deploy Tahanan-Data`, run `sql/roles.sql` as `<prefix>_admin`, run `scripts/secrets.sh`.
2. `cdk deploy Tahanan-Agent` (needs Docker). To use Amazon Nova 2 Lite instead of the default,
   pass `-c llmModel=<inference profile id> -c foundationModel=<model id>` (confirm ids with
   `aws bedrock list-inference-profiles`) and the matching `llmPrice*` values.
3. `pnpm --filter client build` with `VITE_CMS_URL=<site> VITE_AGENT_URL=<agent> VITE_DEMO_MODE=true VITE_GOOGLE_CLIENT_ID= VITE_TURNSTILE_SITE_KEY=`
4. `cdk deploy Tahanan-Web -c publicUrl=<site> -c demoMode=true` (secrets from shell env: DATABASE_URL, PAYLOAD_SECRET, CUSTOMER_SESSION_SECRET, CHAT_IDENTITY_SECRET, AGENT_SERVICE_TOKEN, JOBS_SECRET)
5. From a laptop with the RDS CA bundle: `pnpm --dir cms migrate`, `seed`, `import:fixture`, then
   `search:reindex` with `EMBEDDING_PROVIDER=bedrock-cohere EMBEDDING_MODEL=cohere.embed-multilingual-v3 VECTOR_STORE=s3vectors S3_VECTORS_BUCKET=tahanan-search-<account> S3_VECTORS_INDEX=chunks`.

## Known limits of the demo
No Lambda concurrency caps (new-account quota is 10); CMS secrets are Lambda env vars; Turnstile
and Google sign-in are off; the live demo uses the custom domain https://ecommerce.dionola.com (CloudFront + ACM); real-model evals are manual (`evals-real.yml`).

## Keeping the demo clean

- After test runs, clear orders, carts, chats and notifications without touching the catalog,
  knowledge base or search index: `pnpm --dir cms demo:reset-orders`, then `pnpm --dir cms stock:reset`
  (set `DATABASE_URL` and `DATABASE_SSL_CA_FILE` for Aurora; the reset deletes row by row and takes minutes).
- The NEW badge shows only for products created in the last 30 days. The imported catalog is all
  created on import day, so for a believable demo backdate `products.created_at` (most products
  45 to 345 days old, a handful of recent ones) with a one-off SQL update.
- Deploy with `cdk deploy -e Dionola-Agent Dionola-Web ...` (`-e` = exclusively). Without it CDK also
  deploys `Dionola-Data`, whose current template would replace the Aurora cluster (new master user name).

## Custom domain
The live demo runs at https://ecommerce.dionola.com this way; it is off unless you pass the flags. Request an ACM certificate in us-east-1 (DNS validated), then deploy `Dionola-Web` with
`-c domain=shop.example.com -c certificateArn=<cert arn> -c hostedZoneId=Z... -c hostedZoneName=example.com -c publicUrl=https://shop.example.com`.
This adds the alias and A/AAAA records. `publicUrl` must be the same origin: the CMS (CORS, CSRF, cookies) and the agent
(CORS, from SSM) trust that one origin, and the client must be rebuilt with `VITE_CMS_URL` set to it.
The `*.cloudfront.net` URL keeps serving the static pages but its API calls are cross-origin, so use the custom domain.

## Payment providers (Stripe and PayMongo test mode)
Stripe test mode is verified end to end on the live demo (hosted Checkout, return verification, webhook, cancel with a real refund); PayMongo is a test-mode adapter only and live settlement needs business approval. `e2e/stripe-checkout.spec.ts` runs only with `E2E_STRIPE=1`; the sandbox key is `/dionola/cms/stripe_secret_key` in SSM.
The CMS reads payment settings from SSM SecureStrings at runtime (`STRIPE_SSM_PREFIX=/<prefix>/cms`, set by the
CDK; the role may read only these names). Nothing is stored in the function environment or the template.
Create any of them, no redeploy needed (a container picks changes up on its next cold start, at most a minute
for a retry after a miss):

```bash
P=/dionola/cms   # /<prefix>/cms
aws ssm put-parameter --type SecureString --name $P/stripe_secret_key   --value sk_test_...    # Stripe test key
aws ssm put-parameter --type SecureString --name $P/stripe_webhook_secret --value whsec_...    # optional
aws ssm put-parameter --type SecureString --name $P/paymongo_secret_key --value sk_test_...   # PayMongo test key
aws ssm put-parameter --type SecureString --name $P/paymongo_webhook_secret --value whsk_...  # optional
aws ssm put-parameter --type String       --name $P/payments_provider --value auto            # auto|mock|stripe|paymongo
```

- `auto` offers every provider that has a key, plus the demo GCash mock when no PayMongo key is set.
  `mock` forces the mock; `stripe` or `paymongo` offers only that provider (plus cash on delivery).
- Test keys (`sk_test_`) work in demo mode. Live keys are ignored unless `PAYMENTS_MODE=live` and `DEMO_MODE` is off.
- The return page always verifies the payment with the provider server-side, so webhooks are optional.
  To add them: Stripe dashboard, webhook endpoint `https://<site>/api/webhooks/stripe` (event
  `checkout.session.completed`); PayMongo dashboard, webhook `https://<site>/api/webhooks/paymongo`
  (event `checkout_session.payment.paid`). Paste each signing secret into the matching parameter.
- Test cards: Stripe `4242 4242 4242 4242`; PayMongo test cards and GCash/Maya sandbox numbers are in its docs.
- Cancelling a paid order refunds it through the provider; cancelling an unpaid one expires the hosted session.
