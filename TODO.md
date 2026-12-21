# TODO

Known gaps, in rough priority order. Anything not listed here is either done or tracked in
[docs/QUALITY.md](docs/QUALITY.md).

## Payments

- [ ] **PayMongo live settlement.** Test mode (sandbox GCash, Maya and card with free instant test
  keys) is implemented and unit-tested against PayMongo's API shape. Taking real money needs PayMongo
  to verify the business and activate the account; that is a business process, not a code change.
  Live PayMongo refunds are issued through the same API (`/v1/refunds`) once activated.
- [ ] Paste Stripe and PayMongo **test** keys into SSM (see docs/deploy/aws-demo.md, "Payment
  providers") and run `E2E_STRIPE=1 pnpm exec playwright test -c playwright.live.config.ts stripe-checkout`
  once. Until then both providers are verified with fakes only, not against the real sandboxes.
- [ ] Partial refunds (only full refunds are supported today).
- [ ] Guard against a double stock decrement when a webhook and the return-page verification mark
  the same order paid at the same instant (both check the status first, but there is no row lock).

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

## Storefront polish

- [ ] Redesign the catalog category filter. It is a multi-select dropdown that opens upward over the search bar and looks rough. Use a clean chip row or a side list with counts, keyboard accessible, and keep the URL in sync.
