#!/usr/bin/env bash
# Use a new COMPOSE_PROJECT_NAME for cold volumes, then reuse it for the warm run.
set -euo pipefail
cd "$(dirname "$0")"
: "${COMPOSE_PROJECT_NAME:?Set an isolated proof project name}"
start=$SECONDS
docker compose --progress quiet up -d
ready=false
for attempt in {1..100}; do
  if curl -fsS --max-time 2 http://127.0.0.1:28083/connectors >/dev/null 2>&1 &&
     curl -fsS http://127.0.0.1:29090/-/ready >/dev/null 2>&1 &&
     docker compose exec -T pg pg_isready -U postgres >/dev/null &&
     docker compose exec -T redis redis-cli ping | grep -qx PONG &&
     docker compose exec -T mongo mongosh --quiet --eval 'db.runCommand({ping:1}).ok' | grep -qx 1 &&
     docker compose exec -T broker rpk cluster info >/dev/null; then ready=true; break; fi
  sleep 1
done
[[ $ready == true ]]
echo "ready_seconds=$((SECONDS-start))"
docker compose exec -T broker rpk topic create fixture-heartbeat >/dev/null
echo beat | docker compose exec -T broker rpk topic produce fixture-heartbeat
node reservations.mjs
node cdc.mjs --bff
echo beat | docker compose exec -T broker rpk topic produce fixture-heartbeat
node web.mjs
python3 -m unittest -v test_decisions.py
for attempt in {1..20}; do
  if curl -fsS http://127.0.0.1:29090/api/v1/alerts | grep -q '"state":"firing"'; then break; fi
  sleep 1
done
curl -fsS http://127.0.0.1:29090/api/v1/alerts | python3 -c 'import json,sys;alerts=json.load(sys.stdin)["data"]["alerts"]; assert any(a["labels"]["alertname"]=="MissingFixtureHeartbeat" and a["state"]=="firing" for a in alerts); print("heartbeat alert firing")'
for id in $(docker compose ps -q); do
  docker inspect --format '{{.Name}} oom={{.State.OOMKilled}} restarts={{.RestartCount}}' "$id"
  test "$(docker inspect --format '{{.State.OOMKilled}}' "$id")" = false
done
docker system df
echo "total_seconds=$((SECONDS-start))"
