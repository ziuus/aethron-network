#!/usr/bin/env bash
# Exercise a disposable process. No production target is stopped.
set -euo pipefail
cd "$(dirname "$0")/.."
work=$(mktemp -d)
export STORE=memory OPERATING_MODE=simulation API_PORT=4630 API_SERVICE_KEY=$(openssl rand -hex 32) TELEMETRY_API_KEY=$(openssl rand -hex 32)
cat >"$work/prom.yml" <<YAML
global:
  scrape_interval: 2s
  scrape_timeout: 1s
rule_files: ["$PWD/infra/prometheus-rules.yml"]
scrape_configs:
  - job_name: sentinel-api
    static_configs:
      - targets: ["127.0.0.1:4630"]
YAML
node --import tsx apps/api/src/index.ts >"$work/api.log" 2>&1 &
api=$!
prometheus --config.file="$work/prom.yml" --storage.tsdb.path="$work/data" --web.listen-address=127.0.0.1:4631 >"$work/prom.log" 2>&1 &
prom=$!
trap 'kill "$prom" "${api:-}" 2>/dev/null || true' EXIT
wait_state(){
 for _ in {1..35};do
  sleep 1
  kill -0 "$prom"
  curl -fsS http://127.0.0.1:4631/api/v1/rules 2>/dev/null | node -e '
    const r=JSON.parse(require("fs").readFileSync(0)).data.groups.flatMap(g=>g.rules).find(r=>r.name==="SentinelApiUnavailable");
    if(!r||r.state!==process.argv[1]||r.health!=="ok")process.exit(1);
    console.log(JSON.stringify({name:r.name,state:r.state,evaluation:r.lastEvaluation,alerts:r.alerts}))' "$1" && return
 done
 return 1
}
curl --retry-connrefused --retry 8 --retry-delay 1 -fsS localhost:4630/health >/dev/null
kill -0 "$api"
wait_state inactive
kill "$api"; wait "$api" || true; api=''
wait_state pending
wait_state firing
node --import tsx apps/api/src/index.ts >>"$work/api.log" 2>&1 &
api=$!
wait_state inactive
