# Channels and providers: what was verified

Last updated 2026-12-06. "Docs" means checked against the provider's current official docs.
"Mock" means exercised locally with fakes and signed test payloads. Nothing here has run
against a real account yet; that's the real-stuff step.

| Area | Status | How |
|---|---|---|
| Meta webhook signature (`X-Hub-Signature-256`, HMAC-SHA256 of the raw body) | Mock + unit tests | `cms/tests/channels.test.ts` |
| Meta subscription challenge | Mock | Unit test (verify-token compare is constant-time) |
| Fast ack + queue + worker | Mock, end to end locally | Signed webhook → 200 in ~40 ms, redelivery reported as duplicate, worker reply via the mock agent, `processedAt` set after send |
| Postgres queue (lease, backoff, dead) | Real Postgres | `cms/tests/channelsPg.test.ts` (CI search-evals job) |
| SQS adapter / Lambda batch handler | Unit tests with a fake client | AWS SDK not installed yet (D41); the Lambda wiring comes in Phase 9 |
| Graph API version | Docs | v26.0 released 2026-07-29; v20.0 removed 2026-09-24; v21.0 removed 2027-01-21 |
| Send API auth in a header, `messaging_type: RESPONSE` | Docs + unit test | No real page token used |
| Messenger / Instagram dev-mode test users | **Not done** | Needs a Meta app, a Page and an IG professional account (real-stuff step) |
| PayMongo webhook signature | Docs + unit tests; **fixed** | `t=…,te=…,li=…`; HMAC of `${t}.${raw}`. Compare `te` in test mode and `li` in live mode (it used to accept either), plus a new 5-minute timestamp check |
| PayMongo checkout sessions | Mock | No sandbox key used |
| Lalamove request signing | Docs + unit tests; **fixed** | Raw string is `time\r\nMETHOD\r\npath\r\n\r\nbody` (the blank line was missing, so every real call would have failed). Added the required `Market` and `Request-ID` headers |
| Lalamove order booking | **Not verified; likely wrong** | The request body uses v2 fields (`deliveries`, `requesterContact`) on the v3 `/v3/orders` path. v3 places an order from a quotation (`POST /v3/quotations` first). Needs a sandbox key to rebuild and test |
| Lalamove webhook authenticity | **Not verified** | The code checks a custom `x-lalamove-signature` shared secret. Lalamove's v3 webhook docs are image-only PDFs (updated April 2026), and the signing scheme couldn't be read. Confirm in the partner portal |
| Resend email | Mock | Console output locally |

Sources:
- [Graph API changelog](https://developers.facebook.com/docs/graph-api/changelog)
- [PayMongo webhook setup and securing](https://docs.paymongo.com/docs/developer-tools-webhook-setup-management)
- [Lalamove API v3](https://developers.lalamove.com/)
