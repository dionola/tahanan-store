#!/usr/bin/env bash
# Smoke test against deployed URLs; prints timings for docs/deploy/results (ADR 0014).
# The first deep health call after idle includes Aurora's resume (~15 s, 30 s+ after a day).
set -euo pipefail
CMS_URL="${CMS_URL:?}"; CLIENT_URL="${CLIENT_URL:?}"; AGENT_URL="${AGENT_URL:?}"
t() { curl -fsS -o /dev/null -w '%{http_code} %{time_total}s' "$1"; }
echo "storefront        $(t "$CLIENT_URL/")"
echo "cms health        $(t "$CMS_URL/api/health")"
echo "cms deep (cold?)  $(t "$CMS_URL/api/health?deep=1")"
echo "cms deep (warm)   $(t "$CMS_URL/api/health?deep=1")"
echo "agent health      $(t "${AGENT_URL%/}/health")"
echo "search            $(t "$CMS_URL/api/store/search?q=abaca")"

# Security headers on the storefront, including a deep link served by the SPA fallback
# (set by the CloudFront response-headers policy or the CSP meta tag). Missing ones fail.
check_headers() {
  local url="$1" headers missing=()
  headers="$(curl -fsS -D - -o /dev/null "$url" | tr '[:upper:]' '[:lower:]')"
  for name in content-security-policy x-frame-options x-content-type-options referrer-policy; do
    grep -q "^$name:" <<<"$headers" || missing+=("$name")
  done
  if ((${#missing[@]})); then echo "headers $url MISSING: ${missing[*]}"; return 1; fi
  echo "headers           ok $url"
}
# CHECK_HEADERS=0 skips the header checks (e.g. when testing a host without the CloudFront policy).
if [[ "${CHECK_HEADERS:-1}" == 1 ]]; then
  check_headers "$CLIENT_URL/"
  check_headers "$CLIENT_URL/product/smoke-test-deep-link"
fi
