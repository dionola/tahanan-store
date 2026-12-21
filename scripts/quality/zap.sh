#!/usr/bin/env bash
# OWASP ZAP baseline (passive scan) against the local storefront build and the CMS.
# Fails on any rule marked FAIL in .zap/rules.tsv; warnings are printed, not fatal.
# Needs: Docker, the storefront on :5174 (vite preview), the CMS on $CMS_PORT and the agent
# on $AGENT_PORT.
set -euo pipefail
IMAGE="zaproxy/zap-stable@sha256:d0fa70b1d435b883ed66ab97f8b50a5406dc75e9fbaeef80a8884293c8f9437c" # 2.17.1
CMS_PORT="${CMS_PORT:-3000}"
AGENT_PORT="${AGENT_PORT:-8000}"
OUT="${ZAP_OUT:-test-results/zap}"
mkdir -p "$OUT" && chmod 777 "$OUT"
cp .zap/rules.tsv "$OUT/rules.tsv"

if [[ "$(uname)" == "Linux" ]]; then
  NET=(--network host); HOST=localhost
else
  NET=(); HOST=host.docker.internal # Docker Desktop
fi

FAIL_IDS=()
while IFS=$'\t' read -r id level _; do
  [[ "$level" == FAIL ]] && FAIL_IDS+=("$id")
done < <(grep -v '^#' .zap/rules.tsv)

rc=0
scan() { # scan <name> <url>
  echo "== ZAP baseline: $1 ($2)"
  docker run --rm ${NET[@]+"${NET[@]}"} -v "$PWD/$OUT:/zap/wrk:rw" "$IMAGE" \
    zap-baseline.py -t "$2" -m 2 -T 10 -c rules.tsv -I -J "$1.json" -r "$1.html" \
    | grep -E '^(FAIL|WARN)' || true
  python3 -I -c 'import json,sys; d=json.load(open(sys.argv[1])); bad=[a["name"] for s in d["site"] for a in s["alerts"] if a["pluginid"] in sys.argv[2:]]; print("FAILED:", bad) if bad else None; sys.exit(1 if bad else 0)' \
    "$OUT/$1.json" "${FAIL_IDS[@]}" || rc=1
}
scan storefront "http://$HOST:5174"
scan cms "http://$HOST:$CMS_PORT/api/health"
scan agent "http://$HOST:$AGENT_PORT/health"
[[ $rc -eq 0 ]] && echo "ZAP gate passed" || echo "ZAP gate failed"
exit $rc
