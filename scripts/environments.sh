#!/usr/bin/env bash
# Local, loopback-only integration pair. Requires the existing Compose dependencies.
set -euo pipefail
cd "$(dirname "$0")/.."
umask 077
mkdir -p .sentinel
if [[ "${SKIP_BUILD:-0}" != 1 ]]; then npm run build:web; fi
provision(){
  local mode=$1 db=sentinel_$1
  local pg=(docker compose exec -T pg psql -X -v ON_ERROR_STOP=1 -U postgres)
  if [[ "$("${pg[@]}" -Atc "SELECT 1 FROM pg_database WHERE datname='$db'")" != 1 ]]; then
    "${pg[@]}" -c "CREATE DATABASE $db"
    "${pg[@]}" -d "$db" <infra/db/schema.sql
    "${pg[@]}" -d "$db" -c "INSERT INTO operating_environment(mode) VALUES ('$mode')"
  fi
  [[ "$("${pg[@]}" -d "$db" -Atc 'SELECT mode FROM operating_environment')" == "$mode" ]] || exit 1
  node -e 'let c=require("./infra/connector.json"); for(const k of ["database.dbname","slot.name","publication.name","topic.prefix"])c[k]=process.argv[1];console.log(JSON.stringify(c))' "$db" |
    curl -fsS -X PUT -H 'Content-Type: application/json' --data-binary @- "http://127.0.0.1:38083/connectors/$db/config" >/dev/null
  for name in api telemetry jwt; do
    if [[ ! -s .sentinel/$mode-$name ]];then openssl rand -hex 32 >".sentinel/$mode-$name";fi
  done
}
provision simulation
provision live
if [[ ! -s .sentinel/live-password ]];then openssl rand -hex 16 >.sentinel/live-password;fi
echo 'Live local login: supervisor@localhost. Password stored in .sentinel/live-password'
launch(){
  export OPERATING_MODE=$1 API_PORT=$2 BFF_PORT=$3 OTHER_BFF_ORIGIN=http://127.0.0.1:$4
  export CONNECT_STATUS_URL=http://127.0.0.1:38083/connectors/sentinel_$1/status
  export API_BASE_URL=http://127.0.0.1:$2 DATABASE_URL=postgres://postgres@127.0.0.1:35432/sentinel_$1
  export REDIS_URL=redis://127.0.0.1:36379 KAFKA_BROKERS=127.0.0.1:39092 MONGO_URL=mongodb://127.0.0.1:37087/sentinel_$1
  export SKIP_BUILD=1 STORE=postgres API_SERVICE_KEY="$(cat .sentinel/$1-api)" JWT_SECRET="$(cat .sentinel/$1-jwt)" TELEMETRY_API_KEY="$(cat .sentinel/$1-telemetry)"
  if [[ $1 == live ]];then
    export BFF_USERS="$(node -e 'console.log(JSON.stringify([{id:"local-supervisor",name:"Supervisor",role:"supervisor",email:"supervisor@localhost",password:require("fs").readFileSync(".sentinel/live-password","utf8").trim()}]))')"
  else
    unset BFF_USERS
    if [[ $(docker compose exec -T pg psql -U postgres -d sentinel_simulation -Atc 'SELECT count(*) FROM locations') == 0 ]];then node --import tsx apps/simulator/src/seed.ts;fi
  fi
  exec bash scripts/dev.sh
}
launch simulation 4600 4601 4611 &
sim=$!
launch live 4610 4611 4601 &
live=$!
trap 'kill "$sim" "$live" 2>/dev/null || true' EXIT
wait -n "$sim" "$live"
