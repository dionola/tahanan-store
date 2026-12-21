# ADR 0002 — Google customers, Payload admins

**Status:** accepted (Phase 1)

## Context

Customers need Google sign-in and guest checkout. Admins need Payload's admin UI. v1 used
Cognito for customers and a database role lookup for admin groups.

## Decision

- Admin authentication stays in Payload (`users` collection, roles `owner` / `staff` /
  `support`).
- Customers live in a separate `customers` collection with **no Payload auth**.
- The browser obtains a Google ID token with Google Identity Services and posts it to
  `/api/store/auth/google`. The CMS verifies it with `google-auth-library`, upserts the
  customer, and sets an HttpOnly `ph_customer` JWT cookie (`jose`, 7 days).
- Customer-only endpoints resolve the cookie to a customer id and enforce ownership.
- Guests use an HttpOnly `ph_cart` token; the cart is merged when they sign in.

## Alternatives considered

- **Cognito.** Extra AWS dependency, extra billing, and a second identity system for no
  product benefit.
- **Payload customer auth with passwords.** Adds password reset, breach handling and a
  second login UI; Google is the only required method.
- **Auth.js.** Capable, but adds another auth framework and cookie/session model beside
  Payload's admin auth.

## Consequences

- We own session signing, CSRF/origin checks and cookie settings.
- Google credential verification is a single, auditable endpoint.
- Customer access must be checked in every custom endpoint; Payload collection access is
  not enough because customer requests are not Payload users.
