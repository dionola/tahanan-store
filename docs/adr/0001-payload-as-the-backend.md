# ADR 0001 — One backend: Payload CMS

**Status:** accepted (Phase 1)

## Context

v1 shipped two equivalent backends (Express/TypeScript and ASP.NET Core) behind one
client. That doubled the maintenance surface, had no committed database schema, and made
every feature decision twice. The v2 requirements include an admin UI, role-based access,
media handling, content, orders, promos and an audit log.

## Decision

Use Payload 3 on Next.js as the single application backend and admin. The storefront calls
Payload's REST API for public reads and small custom endpoints for customer sessions,
carts and wishlists. Raw SQL is limited to transactions and retrieval where Payload's
local API is the wrong shape.

## Alternatives considered

- **Keep Express and add a separate CMS.** More moving parts; two auth systems; duplicated
  order rules.
- **Build an admin in React again.** v1 showed how much undifferentiated CRUD that costs.
- **Use a headless SaaS CMS.** Less control over order state, webhooks and vector search;
  harder to demonstrate the database design.

## Consequences

- One schema, one migration history, one audit log.
- Payload's access functions become the security boundary; custom endpoints must use
  `overrideAccess` carefully and enforce ownership themselves.
- Admin UI is free, but domain-specific screens (dashboard, refunds, inbox) are custom
  Payload views later.
