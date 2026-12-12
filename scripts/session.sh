#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
if [[ -f .env ]]; then set -a; source .env; set +a; fi
export API_URL="${API_URL:-http://127.0.0.1:${API_PORT:-4400}}"
port=$(node -e 'console.log(new URL(process.env.API_URL).port)')
session=".sentinel/$port"
if [[ "$1" == dev ]]; then
  umask 077
  mkdir -p .sentinel
  if [[ ! -f "$session" ]]; then
    (set -C; openssl rand -hex 32 >"$session")
  fi
fi
if [[ "$API_URL" =~ ^http://(localhost|127\.0\.0\.1):[0-9]+$ && -f "$session" ]]; then
  export API_SERVICE_KEY="${API_SERVICE_KEY:-$(cat "$session")}"
  export TELEMETRY_API_KEY="${TELEMETRY_API_KEY:-$(printf '%s' "$API_SERVICE_KEY" | openssl dgst -sha256 -r | cut -d' ' -f1)}"
fi
case "$1" in
  dev) exec bash scripts/dev.sh ;;
  simulate) shift; exec node --import tsx apps/simulator/src/run.ts "$@" ;;
  seed) exec node --import tsx apps/simulator/src/seed.ts ;;
  verify) exec node scripts/verify-stack.mjs ;;
esac
