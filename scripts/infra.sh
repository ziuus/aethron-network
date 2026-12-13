#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
if [[ -z "${DOCKER_HOST:-}" && -S "/run/user/$UID/docker.sock" ]]; then export DOCKER_HOST="unix:///run/user/$UID/docker.sock"; fi
case "${1:-up}" in
  up)
    docker compose up -d pg broker mongo redis
    for _ in {1..60}; do
      if docker compose exec -T pg pg_isready -U postgres -d sentinel >/dev/null; then break; fi
      sleep 1
    done
    docker compose exec -T pg psql -v ON_ERROR_STOP=1 -U postgres -d sentinel <infra/db/schema.sql
    docker compose exec -T pg psql -v ON_ERROR_STOP=1 -U postgres -d sentinel -c "INSERT INTO operating_environment(mode) VALUES ('simulation') ON CONFLICT DO NOTHING"
    docker compose up -d connect
    curl --retry 40 --retry-delay 2 --retry-all-errors -fsS -X PUT -H 'Content-Type: application/json' --data @infra/connector.json http://127.0.0.1:38083/connectors/sentinel/config >/dev/null
    for _ in {1..60}; do
      if curl -fsS http://127.0.0.1:38083/connectors/sentinel/status | grep -q '"tasks":\[{"id":0,"state":"RUNNING"'; then exit 0; fi
      sleep 1
    done
    echo "Check connector status on port 38083" >&2; exit 1 ;;
  down) docker compose down ;;
  *) echo 'usage: scripts/infra.sh up|down' >&2; exit 2 ;;
esac
