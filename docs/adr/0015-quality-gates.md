# ADR 0015: Accessibility, Lighthouse and OWASP ZAP gates; security headers from one source

**Status:** accepted (2026-12-06)

## Context
Prompt K asks for an OWASP ZAP baseline against a local run, an axe/Lighthouse gate, and project
skills. Running them for the first time found real issues:
- **Contrast:** footer text and headings were too faint, and so was the "new" badge (white on
  green-600).
- **Missing names:** image-thumbnail buttons, the chat send button, the "Sort by" select and four
  address selects had no accessible name. The bag button's name didn't include its visible item
  count.
- **Signed-out 401:** `/api/store/auth/me` returned 401 for signed-out visitors. That logged a
  console error on every page and cost Lighthouse best-practices points.
- **Missing headers:** the storefront, CMS and agent sent no CSP, anti-clickjacking, nosniff or
  Permissions-Policy headers, and the CMS sent `X-Powered-By`.
- **AWS media bug:** the AWS Web stack never set `MEDIA_STORAGE=s3`, so uploads would have gone
  to local disk.

## Decisions
1. **axe (WCAG 2.2 A/AA)** runs in Playwright (`e2e/a11y.spec.ts`) on 7 pages plus the bag,
   checkout, sign-in dialog and chat panel. Serious and critical violations fail CI.
   - The helper waits for animations to finish first; otherwise contrast is measured mid-fade.
   - axe-core 4.14.1 is loaded from the already-locked copy (D81).
   - The decorative footer watermark is `aria-hidden` and excluded from axe
     (WCAG 1.4.3 exempts logotypes and pure decoration). Restyling it would change the brand.
2. **Lighthouse 13.6.0** (pinned, run with `npx`) checks the production build served by
   `vite preview`, desktop preset, on home, product, about and checkout.
   - Floors: accessibility 0.95, best-practices 0.9, SEO 0.9, performance 0.6. Performance is
     loose because runners vary.
   - Checkout is `noindex` by design, so its SEO isn't gated.
   - Scores are produced by `scripts/quality/lighthouse.mjs`.
3. **OWASP ZAP 2.17.1 baseline** (passive; image pinned by digest) scans the storefront build,
   the CMS and the agent. Rules in `.zap/rules.tsv`:
   - **FAIL** for what's fixed now and must stay fixed: CSP present, anti-clickjacking,
     nosniff, Permissions-Policy, no `X-Powered-By` or server version, cookie flags,
     cross-domain JS, CORS misconfiguration, error and PII disclosure.
   - **WARN** for accepted items: `style-src 'unsafe-inline'`, which Radix and Google sign-in
     need; the Payload admin CSP that limits framing, plugins and `<base>` only; COEP/COOP/CORP
     (see 4).
   - **IGNORE** for informational rules.
   - A negative check confirmed the gate fails on an endpoint without these headers.
4. **Security headers from one source:**
   - **Storefront:** `client/src/lib/securityHeaders.ts` builds a strict CSP from the CMS and
     agent URLs.
     - `script-src` allows only self, Google Identity and Turnstile; `img-src` only self and the
       CMS (images come through the CMS proxy).
     - Clickjacking is blocked with `frame-ancestors 'none'` plus `X-Frame-Options: DENY`.
     - Also nosniff, Referrer-Policy, Permissions-Policy, HSTS, `COOP same-origin-allow-popups`
       (Google's sign-in popup needs it) and `CORP same-origin`. No COEP, which would block the
       Google and Turnstile iframes.
     - The build injects the same CSP as a `<meta>` tag, minus `frame-ancestors`, which only
       works as a header. `vite preview` sends the full set.
   - **CMS:** `next.config.ts` turns off `poweredByHeader` and sets nosniff, `SAMEORIGIN`,
     Referrer-Policy, Permissions-Policy and HSTS. API routes get a deny-all CSP. There's no
     CORP, because the storefront loads CMS images cross-origin.
   - **Agent:** a middleware sets nosniff, `DENY`, a deny-all CSP, `no-referrer` and `no-store`.
5. **`/api/store/auth/me`** answers signed-out visitors with `200 {customer: null}`.
6. **Project skills** in `.claude/skills/`: `add-tool`, `add-eval-case`, `add-endpoint` and
   `add-deploy-target`. Each lists the files to touch and ends with the gates its change must
   pass.

## Consequences and open items
- **The e2e suite now also runs against the production build locally.** Every flow passes with
  the CSP on, except the three that need mock sign-in, which exists only in dev builds by design.
- **AWS storefront headers (open, at deploy).** The storefront is served from S3 behind CloudFront. The meta CSP applies,
  but `frame-ancestors`, `X-Frame-Options`, nosniff and HSTS need a CloudFront response-headers
  policy, which is not yet in the CDK stack (listed as a limitation in the README).
- **Payload admin CSP.** A full CSP for the admin needs Payload-specific allowances; it's
  deferred, and ZAP reports it as a warning.
