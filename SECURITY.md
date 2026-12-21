# Security policy

## Reporting a vulnerability
Please report suspected vulnerabilities privately through GitHub's "Report a vulnerability"
(Security tab) rather than a public issue. Include steps to reproduce and the affected
component (`client`, `cms`, `agent`, `deploy/aws`). Expect an acknowledgement within a few days.

## Scope notes
- This is a reference/demo project. No real customer data or payment credentials are stored in the repository.
- **Demo switches** (`DEMO_MODE`, `ALLOW_MOCK_AUTH`, `ALLOW_MOCK_PAYMENTS`, `TURNSTILE_DISABLED`) disable
  authentication and payment controls. They default to off, mock sign-in and mock payments additionally
  require `DEMO_MODE=true` in production, and the CDK sets them only with `-c demoMode=true`. A deployment
  that sets them is not a production deployment.
- Lambda function URLs are public by design; abuse controls (signed chat identity, Turnstile, rate limits,
  daily budget, kill switch) live in the application.

## Practices
- Secrets only in environment/SSM, never in git; `.env*` files are ignored (`.env.example` holds placeholders).
- CI runs gitleaks, Semgrep, bandit, `pnpm audit`, `pip-audit` and Trivy (see [docs/QUALITY.md](docs/QUALITY.md)).
- Dependencies are locked (`pnpm-lock.yaml`, `agent/uv.lock`, hashed `agent/requirements.lock.txt`); pnpm enforces a
  7-day minimum release age, `trustPolicy: no-downgrade` and `blockExoticSubdeps`. GitHub Actions are pinned to commit SHAs.
