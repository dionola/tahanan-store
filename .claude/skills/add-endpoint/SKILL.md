---
name: add-endpoint
description: Add an HTTP endpoint to the Payload CMS (storefront API, agent API or internal job) with validation, auth, tests and route registration. Use when asked to add or change a /api/store, /api/agent or job route.
---

# Add a CMS endpoint

All custom routes are Payload endpoints registered in `cms/src/payload.config.ts`
(`{ path, method, handler }`; Payload prefixes `/api`). Pick the kind first:

| Kind | Path | Auth | Example |
|---|---|---|---|
| Storefront | `/store/...` | customer cookie (`currentCustomerId`) or cart cookie; anonymous allowed only for public reads | `cms/src/endpoints/commerceEndpoints.ts` |
| Agent API | `/agent/...` | wrap with `agentEndpoint()` (service token + signed chat identity) | `cms/src/agentApi/endpoints.ts` |
| Job | `/store/jobs/...` | `validJobSecret(req.headers.get('x-jobs-secret'))` | `cms/src/endpoints/jobEndpoints.ts` |
| Webhook | `/webhooks/...` | provider signature, replay window, dedupe | `cms/src/commerce/paymentWebhook.ts` |

## Checklist
- Validate input explicitly (types, lengths, enums); return 400 with a short message.
- Money is integer centavos; never trust client prices: recompute on the server.
- Ownership: a customer only ever sees their own orders, addresses and cart.
- Errors: expected → 4xx JSON; unexpected → log with `req.payload.logger.error({ err, traceId })`
  and return 500 **without** internals. No PII or secrets in logs.
- Don't touch the DB on cheap, frequent routes (keeps Aurora/Neon asleep; see `/api/health`).
- Security headers and CORS (`CLIENT_URL`) are global; don't set them per route.
- Never change `GET /api/store/image` (the image proxy) or catalog data.
- Client side: call it through `client/src/lib/cms.ts` (`cmsFetch`), not raw `fetch`.

## Tests (`cms/tests/*.test.ts`, vitest)
Call the handler with a fake request: `{ headers: new Headers(...), json: async () => body,
routeParams, payload: fakePayload } as unknown as PayloadRequest`. Cover success, auth failure,
bad input and another customer's data. Use `randomBytes` for test secrets (Semgrep flags
literals).

## Gates
```bash
pnpm --filter cms lint && pnpm --filter cms typecheck && pnpm --filter cms test:coverage
pnpm test:e2e            # if the storefront uses it (CMS + client running)
```
A new migration goes in `cms/src/migrations/` (`pnpm --dir cms migrate:create`); verify it on a
fresh database, not the dev one (it was set up with dev push).
