# TODO

Known gaps, in rough priority order. Anything not listed here is either done or tracked in
[docs/QUALITY.md](docs/QUALITY.md).

## Payments

- [ ] **PayMongo live settlement.** Test mode (sandbox GCash, Maya and card with free instant test
  keys) is implemented and unit-tested against PayMongo's API shape. Taking real money needs PayMongo
  to verify the business and activate the account; that is a business process, not a code change.
  Live PayMongo refunds are issued through the same API (`/v1/refunds`) once activated.
- [x] Stripe test mode verified end to end on https://ecommerce.dionola.com: hosted Checkout,
  server-side verification on return, webhook, and cancel issuing a real Stripe refund. The spec
  (`E2E_STRIPE=1 pnpm exec playwright test -c playwright.live.config.ts stripe-checkout`) runs only on
  request; the sandbox key is in SSM `/dionola/cms/stripe_secret_key` and `sk_live_` keys are refused in
  demo mode. PayMongo test keys have not been exercised against the real sandbox.
- [ ] Partial refunds (only full refunds are supported today).
- [ ] Guard against a double stock decrement when a webhook and the return-page verification mark
  the same order paid at the same instant (both check the status first, but there is no row lock).

## Channels

- [ ] **Meta Messenger / Instagram.** The webhook, signature check, queue and reply worker are
  written and tested with signed fixtures, but never exercised against a real Meta app (needs app
  review, a Page and a verified business). See [docs/channels/verified.md](docs/channels/verified.md).

## Search and assistant quality

- [ ] Search eval sets are small (8 Taglish, 8 paraphrase queries, and the paraphrase queries were
  visible while the Nova 2 Lite query rewrite was designed). Grow them before trusting the 0.875 / 1.00
  recall in [docs/QUALITY.md](docs/QUALITY.md); one- and two-word Tagalog queries ("lalagyan ng
  alahas") are not rewritten (3+ content words only) and remain the weak spot.
- [ ] Redesign the category chip row: it works (counts, URL sync) but looks cluttered with many
  categories and a "More" button.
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
