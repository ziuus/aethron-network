#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

case "${1:-up}" in
  up)
    docker compose up -d postgres redis mongo redpanda
    echo "waiting for postgres..."
    for _ in $(seq 1 60); do
      if docker compose exec -T postgres pg_isready -U sc -d supplychain >/dev/null 2>&1; then break; fi
      sleep 1
    done
    docker compose exec -T postgres psql -v ON_ERROR_STOP=1 -U sc -d supplychain < infra/db/schema.sql
    echo "infra ready: postgres:5432 redis:6379 mongo:27017 kafka:9092"
    ;;
  down)
    docker compose down
    ;;
  clean)
    docker compose down -v
    ;;
  *)
    echo "usage: scripts/infra.sh [up|down|clean]" >&2
    exit 2
    ;;
esac
