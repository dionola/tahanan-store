#!/usr/bin/env bash
# Creates the SecureString parameters the stacks read (ADR 0014). Idempotent: existing
# parameters are kept unless FORCE=1. Values come from the environment or are generated.
# Needs: aws CLI with credentials, openssl. Never prints secret values.
set -euo pipefail
PREFIX="${PREFIX:-tahanan}"
REGION="${AWS_REGION:-ap-southeast-1}"
DB_HOST="${DB_HOST:?set DB_HOST (Tahanan-Data output DbEndpoint)}"
CA="/var/task/rds-ca.pem"

gen() { openssl rand -hex 32; }

put() { # put <path> <value>
  if [[ "${FORCE:-0}" != 1 ]] && aws ssm get-parameter --region "$REGION" --name "$1" >/dev/null 2>&1; then
    echo "keep  $1"
    return
  fi
  aws ssm put-parameter --region "$REGION" --name "$1" --type SecureString --overwrite --value "$2" >/dev/null
  echo "set   $1"
}

CMS_DB_PASSWORD="${CMS_DB_PASSWORD:?set CMS_DB_PASSWORD (same value used for sql/roles.sql)}"
AGENT_DB_PASSWORD="${AGENT_DB_PASSWORD:?set AGENT_DB_PASSWORD (same value used for sql/roles.sql)}"

# Shared by agent and CMS
put "/$PREFIX/agent/chat_identity_secret" "${CHAT_IDENTITY_SECRET:-$(gen)}"
put "/$PREFIX/agent/agent_service_token" "${AGENT_SERVICE_TOKEN:-$(gen)}"
put "/$PREFIX/agent/database_url" \
  "postgresql://tahanan_agent:${AGENT_DB_PASSWORD}@${DB_HOST}:5432/phcommerce?sslmode=verify-full&sslrootcert=${CA}"
[[ -n "${LANGFUSE_SECRET_KEY:-}" ]] && put "/$PREFIX/agent/langfuse_secret_key" "$LANGFUSE_SECRET_KEY"
[[ -n "${LANGFUSE_PUBLIC_KEY:-}" ]] && put "/$PREFIX/agent/langfuse_public_key" "$LANGFUSE_PUBLIC_KEY"
[[ -n "${SENTRY_DSN:-}" ]] && put "/$PREFIX/agent/sentry_dsn" "$SENTRY_DSN"

# CMS only (passed to the CMS Lambda environment at deploy time)
put "/$PREFIX/cms/database_url" "postgresql://tahanan_cms:${CMS_DB_PASSWORD}@${DB_HOST}:5432/phcommerce"
put "/$PREFIX/cms/payload_secret" "${PAYLOAD_SECRET:-$(gen)}"
put "/$PREFIX/cms/customer_session_secret" "${CUSTOMER_SESSION_SECRET:-$(gen)}"
[[ -n "${TURNSTILE_SECRET_KEY:-}" ]] && put "/$PREFIX/cms/turnstile_secret_key" "$TURNSTILE_SECRET_KEY"
[[ -n "${META_APP_SECRET:-}" ]] && put "/$PREFIX/cms/meta_app_secret" "$META_APP_SECRET"
[[ -n "${META_VERIFY_TOKEN:-}" ]] && put "/$PREFIX/cms/meta_verify_token" "$META_VERIFY_TOKEN"
[[ -n "${META_PAGE_ACCESS_TOKEN:-}" ]] && put "/$PREFIX/cms/meta_page_access_token" "$META_PAGE_ACCESS_TOKEN"

# Job Lambdas → CMS job endpoints
put "/$PREFIX/jobs/jobs_secret" "${JOBS_SECRET:-$(gen)}"
echo "done"
