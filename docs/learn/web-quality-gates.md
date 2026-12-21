# Web quality gates: axe, Lighthouse, OWASP ZAP and security headers

## What they are
- **axe-core:** an accessibility rules engine (WCAG). Here it runs inside Playwright on real
  pages and dialogs.
- **Lighthouse:** Google's page audit. It scores performance, accessibility, best practices and
  SEO.
- **OWASP ZAP baseline:** a passive security scan. It crawls the site and flags risky responses,
  such as missing headers, leaky errors or bad cookies, without attacking anything.
- **Security headers:** the browser-side defences a server opts into. Examples are a Content
  Security Policy, framing rules, nosniff and Permissions-Policy.

## Why they're used here
- Each gate found real issues on its first run: faint text, unlabeled controls, no CSP or
  clickjacking protection, and a 401 on every page view.
- As CI gates they stop those issues from coming back.
- Pinned tool versions make the results reproducible.

## Alternatives
- **Accessibility:** pa11y, Accessibility Insights, manual screen-reader passes. Automated tools
  catch roughly a third of real issues, so they don't replace manual testing.
- **Performance:** WebPageTest, Lighthouse CI server (stores history), real-user monitoring.
- **Security scanning:** Burp Suite, Nuclei, ZAP full/active scans. Only run active scans against
  systems you own, outside production.

## Cloud equivalents for headers and WAF
| | AWS | Azure | GCP |
|---|---|---|---|
| Response headers at the edge | CloudFront response-headers policy | Front Door rules engine / SWA `globalHeaders` | Cloud CDN custom response headers / Firebase `headers` |
| WAF | AWS WAF | Azure WAF (Front Door / App Gateway) | Cloud Armor |
| Synthetic checks | CloudWatch Synthetics | Application Insights availability tests | Cloud Monitoring uptime checks |

## AIP-C01 domain
- **Security, compliance and governance** for GenAI apps: protecting the chat UI and the APIs
  around the model, and avoiding data leaks through errors or headers.
- **Testing and validation:** quality gates in CI.

## Interview questions
1. **What does a CSP protect against, and what's the weakest part of yours?**
   - It limits where scripts, frames and connections can come from, which limits the impact of
     XSS and data exfiltration.
   - Mine keeps `style-src 'unsafe-inline'` because UI libraries need it. That allows CSS
     injection, which is much less dangerous than script injection.
2. **Why can't `frame-ancestors` go in a meta tag?**
   - Browsers only honour it as a response header.
   - On hosts that can't send headers, you need an edge layer (CloudFront, Front Door) or
     `X-Frame-Options` from somewhere else.
3. **An automated axe run passes. Is the site accessible?**
   - Not necessarily. axe catches machine-checkable issues like contrast, names and roles.
   - Keyboard flow, focus order, meaningful text and screen-reader experience need manual
     testing.
4. **Passive versus active ZAP scans?**
   - A passive (baseline) scan only inspects responses, so it's safe for CI against anything you
     own.
   - An active scan sends attacks such as SQL injection payloads. Use it only on disposable
     environments, with permission.
5. **Why return 200 rather than 401 from "who am I" when signed out?**
   - "Nobody" is a valid answer, not an error.
   - A 401 adds console noise, hurts Lighthouse best-practices and can trip error monitoring on
     every page view.
