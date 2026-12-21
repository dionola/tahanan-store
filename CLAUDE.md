# CLAUDE.md

Guidance for Claude Code (and humans) working in this repo. Keep it short and true; if code
and this file disagree, fix one of them in the same change.

## What this is
Tahanan: React/Vite storefront (`client/`), Payload CMS 3 on Next.js (`cms/`), Python FastAPI +
LangGraph shopping agent (`agent/`), evals (`evals/`), AWS CDK (`deploy/aws/`). See
`docs/architecture.md`, `docs/DECISIONS.md` and `docs/QUALITY.md`.

## Never change
Catalog fixture data and `cms/src/seed/` (they build the catalog content), and the image proxy
(`GET /api/store/image`), unless the task is specifically about them.

## Toolchain
- Node 22 (`.nvmrc`), pnpm 10.27 (`pnpm install --frozen-lockfile`).
- Python 3.12 via uv: `cd agent && uv sync --locked --extra dev`.
- Postgres 17 + pgvector for integration work: `docker run -p 55432:5432 pgvector/pgvector:pg17`.

## Gates (CI fails if any break)
| Gate | Command |
|---|---|
| JS lint / types / tests | `pnpm lint && pnpm typecheck && pnpm test` |
| Agent lint / types | `cd agent && uv run ruff check app tests && uv run mypy --config-file mypy.ini app` |
| Agent complexity ≤ 5 | ruff `C901` (`max-complexity = 5` in `agent/pyproject.toml`) |
| Functions ≤ 100 lines | `python scripts/check_function_length.py agent/app agent/tests` |
| Agent tests ≥ 90% | `cd agent && uv run pytest --cov=app --cov-fail-under=90` (set `TEST_DATABASE_URL` to also test Postgres memory) |
| Locked Docker deps | `agent/Dockerfile` exports `agent/uv.lock` (`--locked`) and installs it with `--require-hashes`; CI builds the image and imports the app |
| Secrets | gitleaks (history and tree) |
| SAST | Semgrep `p/default,p/typescript,p/python,p/owasp-top-ten`; bandit on `agent/app` |
| Python CVEs | `uv export --project agent --locked --no-dev --no-emit-project --no-header --format requirements-txt -o /tmp/req.txt`, then `uvx pip-audit -r /tmp/req.txt --require-hashes --disable-pip` |
| AWS IaC | `pnpm --filter deploy-aws test` and `cdk synth -c budgetEmail=ci@example.com -q` |
| Accessibility | `e2e/a11y.spec.ts` (axe WCAG 2.2 A/AA; serious and critical fail) |
| Lighthouse | `node scripts/quality/lighthouse.mjs` against `vite preview` (floors in the script) |
| OWASP ZAP | `scripts/quality/zap.sh` (FAIL rules in `.zap/rules.tsv`) |

After changing agent dependencies: `uv lock` (the Dockerfile installs from `uv.lock`).

## Project skills (`.claude/skills/`)
`add-tool` (agent tool), `add-eval-case` (eval datasets), `add-endpoint` (CMS routes). Each ends with the gates its change must pass.

## Conventions
- Conventional Commits.
- Money is integer centavos everywhere.
- Mock/deterministic model paths are for tests and CI only; real providers are chosen by config.
- Demo switches (`DEMO_MODE`, `ALLOW_MOCK_*`) default off; only `-c demoMode=true` in CDK turns them on.
- No secrets in git; only `.env.example`.
- New technology → `docs/learn/<tech>.md`. A decision → a row in `docs/DECISIONS.md` (ADR if big).
- Don't push, deploy, create cloud resources or spend money without the owner's OK.
