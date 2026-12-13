#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
export JWT_SECRET="${JWT_SECRET:-$(openssl rand -hex 32)}"
export API_BASE_URL="${API_BASE_URL:-http://127.0.0.1:${API_PORT:-4400}}"
if [[ "${SKIP_BUILD:-0}" != 1 ]]; then npm run build:web; fi
node --import tsx apps/api/src/index.ts &
api=$!
trap 'kill "$api" 2>/dev/null || true' EXIT
if [[ "${OPERATING_MODE:-}" == live || "${NODE_ENV:-}" == production ]];then
  curl -fsS --retry 12 --retry-delay 1 --retry-connrefused "$API_BASE_URL/health" >/dev/null
fi
node --import tsx apps/bff/src/index.ts &
bff=$!
trap 'kill "$api" "$bff" 2>/dev/null || true' EXIT
wait -n "$api" "$bff"
