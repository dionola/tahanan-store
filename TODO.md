# TODO

Known gaps, in rough priority order. Anything not listed here is either done or tracked in
[docs/QUALITY.md](docs/QUALITY.md).

## Payments

- [ ] **PayMongo live payments.** The provider code exists (`cms/src/commerce/payments.ts`,
  signed webhook in `paymentWebhook.ts`) and runs in test mode with free, instant test keys.
  Live settlement needs PayMongo to verify the business and activate the account; that is a
  business process, not a code change. Until then **Stripe (test mode) is the working online
  payment path** and the demo also offers a mock GCash option. PayMongo refunds are not
  automated (the provider needs the payment id; refunds go through its dashboard).
- [ ] Stripe live mode. Only a configuration change plus a live key; the code refuses `sk_live_`
  keys in demo mode on purpose. Add a Stripe webhook endpoint
  (`/api/webhooks/stripe`) and store `stripe_webhook_secret` in SSM before going live.
- [ ] Partial refunds (only full refunds are supported today).
- [ ] Guard against a double stock decrement when the Stripe webhook and the return-page
  verification mark the same order paid at the same instant (both check the status first, but
  there is no row lock).

## Channels

- [ ] **Meta Messenger / Instagram.** The webhook, signature check, queue and reply worker are
  written and tested with signed fixtures, but never exercised against a real Meta app (needs app
  review, a Page and a verified business). See [docs/channels/verified.md](docs/channels/verified.md).

## Search and assistant quality

- [ ] Taglish and paraphrase search is the weakest area (see the real-model numbers in
  [docs/QUALITY.md](docs/QUALITY.md)). Next steps: embed an English gloss alongside Tagalog
  product copy, or have the assistant rewrite non-English queries before searching.
- [ ] Hide catalog duplicates: the imported catalog contains the same product several times,
  which crowds vector results and shows repeated cards.
- [ ] A reranker (Cohere Rerank on Bedrock) over the fused results.
- [ ] Real-model evals run only on demand; schedule them and track results over time.

## Operations and security (demo trade-offs)

- [ ] Monitoring and alarms (Lambda errors, Aurora, Bedrock spend), backups beyond the 7-day
  Aurora default, and a restore drill.
- [ ] CMS secrets other than Stripe are Lambda environment variables; move them to SSM like the
  Stripe keys.
- [ ] CloudFront WAF, access logs and a response-headers policy; the demo database endpoint is
  public (TLS only) to avoid NAT and RDS Proxy cost.
- [ ] Turnstile and Google sign-in are off in the demo.
- [ ] Manual screen-reader pass (only automated axe checks so far).
- [ ] Lighthouse and OWASP ZAP gates have only run in CI, not locally.
