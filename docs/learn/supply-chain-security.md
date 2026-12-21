# Supply-chain and code security in CI (gitleaks, Semgrep, pip-audit, lock files)

## What it is
Four cheap checks that run on every pull request:

| Tool | Question it answers |
|---|---|
| **gitleaks** | Did anyone commit a secret (API key, token, password), now or in history? |
| **Semgrep** | Does the code contain a known-dangerous pattern (TLS checks off, path traversal, unpinned CI actions, root containers)? This is SAST: static application security testing. |
| **pip-audit** / `pnpm audit` | Does any dependency version have a published vulnerability (CVE/PYSEC/GHSA)? |
| **Lock files** (`uv.lock`, `requirements.lock.txt` with hashes, `pnpm-lock.yaml` + `--frozen-lockfile`) | Will CI and the Docker image install exactly the versions we tested, byte for byte? |

## Why it's used here
The audit found unpinned installs in the Dockerfile, `--no-frozen-lockfile` in CI and no secret
or SAST scanning. The first real run then found:
- 14 known vulnerabilities in Starlette (FastAPI's web layer), because `fastapi` was capped below 0.116;
- 9 secret-like strings in git history (6 in deleted v1 files);
- TLS verification turned off for the search database pool.

All of these were fixed or reviewed in phase 1.

## Alternatives
- Secrets: GitHub secret scanning / push protection, TruffleHog, detect-secrets.
- SAST: CodeQL (free on public repos), SonarQube/SonarCloud, Snyk Code, Bandit (Python only).
- Dependency CVEs: Dependabot/Renovate alerts, Snyk Open Source, OSV-Scanner, Trivy (also scans containers).
- Locking: Poetry/pdm locks, pip-tools `--generate-hashes`.

## How it maps to work and to each cloud
| Concern | AWS | Azure | GCP |
|---|---|---|---|
| Image CVE scan | ECR image scanning (Inspector) | Defender for Containers (ACR) | Artifact Analysis |
| Secret storage (so nothing needs committing) | SSM Parameter Store / Secrets Manager | Key Vault | Secret Manager |
| Code scanning in pipelines | CodeGuru Security / CodeBuild step | Azure DevOps + GitHub Advanced Security | Cloud Build step |

At work you use Azure DevOps and Jenkins. The same four steps drop into either as pipeline
stages, and the commands are identical.

## AIP-C01 domain
Mostly **security, compliance and governance**: protecting credentials used to call models and
keeping the supply chain of an AI app trustworthy.

## Interview questions
1. **Why pin GitHub Actions to a commit SHA instead of `@v4`?** A tag can be moved to new code, including by an attacker who compromises the action's repo. A SHA can't change. The tag stays in a comment for readability, and Renovate/Dependabot can bump the SHA.
2. **gitleaks found secrets in old history. Why not just delete them?** Deleting the file doesn't remove it from history, and rewriting history breaks every clone. The right fix is to **rotate** the credential so the leaked value is useless, then allowlist the reviewed fingerprint so new leaks still fail.
3. **What does `--require-hashes` add on top of version pins?** It verifies the downloaded file's SHA-256, so a re-published or tampered package with the same version number is rejected.
4. **Semgrep vs CodeQL?** Semgrep is pattern-based, fast and easy to write custom rules for. CodeQL builds a database of the code and does deeper data-flow analysis, but is slower and harder to customise. Many teams run both.
5. **What is `minimumReleaseAge` in pnpm for?** It refuses package versions published in the last N minutes (7 days here). Most malicious npm releases are caught and pulled within days, so waiting avoids installing them.
