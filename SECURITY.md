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

## Cost abuse controls

The chat agent calls a paid model without a login (only a signed, 2 hour chat identity), so it is limited in
layers. Caps live in `agent/app/config.py`; the deployed values are set in `deploy/aws/lib/agent-stack.ts`.
- Per IP: 10 chats a minute in the deployed stack (`RATE_LIMIT_IP_PER_MINUTE`). The IP is the last
  `X-Forwarded-For` entry (`TRUSTED_PROXY_HOPS=1`), which the Lambda function URL itself appends, so it cannot be forged.
- Per chat session: 8 a minute and 150 a day.
- Whole shop: a daily model spend cap, `DAILY_BUDGET_USD`, set to **$0.25** by `-c agentDailyBudgetUsd` (default
  0.25; the agent's own default of $1 is too high for a $10 total pool). Past it the assistant says it is resting.
- A refusal is an ordinary 200 stream with a one line message ("Too many messages. Try again in a minute."),
  which the chat widget shows as a reply, not an HTTP 429.
- Kill switch: `AGENT_KILL_SWITCH=true` or the `chat_disabled` flag.
- Hard stop: the `Dionola-Budget` stack has a budget action. When actual spend passes 90% of the monthly budget,
  AWS Budgets attaches the managed policy `<prefix>-spend-deny` to the roles named in `-c guardedRoles=a,b` (the
  agent and kiosk Lambda roles). It denies `bedrock:InvokeModel*`, `bedrock:Converse*`, `bedrock:ApplyGuardrail`
  and `transcribe:StartStreamTranscription*`; nothing else is touched. Cost data lags up to about a day, so it is a
  backstop. Lift it with `aws iam detach-role-policy --role-name <role> --policy-arn <policy arn>` for each guarded
  role (`aws budgets describe-budget-actions-for-budget --account-id <id> --budget-name <prefix>-monthly`
  lists them). Role names come from the deployed stacks and change if a role is replaced, so redeploy
  `Dionola-Budget` with the new names after that.

## Practices
- Secrets only in environment/SSM, never in git; `.env*` files are ignored (`.env.example` holds placeholders).
- CI runs gitleaks, Semgrep, bandit, `pnpm audit`, `pip-audit` and Trivy (see [docs/QUALITY.md](docs/QUALITY.md)).
- Dependencies are locked (`pnpm-lock.yaml`, `agent/uv.lock`, hashed `agent/requirements.lock.txt`); pnpm enforces a
  7-day minimum release age, `trustPolicy: no-downgrade` and `blockExoticSubdeps`. GitHub Actions are pinned to commit SHAs.
