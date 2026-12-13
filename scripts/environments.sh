#!/usr/bin/env bash
# Local, loopback-only integration pair. Requires the existing Compose dependencies.
set -euo pipefail
cd "$(dirname "$0")/.."
# Separate loopback pair for browser acceptance. Never point rehearsal at operator data.
prefix=sentinel
secrets=.sentinel
redis_db=0
if [[ ${AETHRON_REHEARSAL:-0} == 1 ]]; then
  prefix=qa
  secrets=.sentinel/qa
  redis_db=12
fi
umask 077
mkdir -p "$secrets"
if [[ "${SKIP_BUILD:-0}" != 1 ]]; then npm run build:web; fi
provision(){
  local mode=$1 db=${prefix}_$1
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
    if [[ ! -s ${secrets}/$mode-$name ]];then openssl rand -hex 32 >"${secrets}/$mode-$name";fi
  done
}
provision simulation
provision live
if [[ ! -s $secrets/live-password ]];then openssl rand -hex 16 >$secrets/live-password;fi
echo "Live local login: supervisor@localhost. Password stored in $secrets/live-password"
launch(){
  export OPERATING_MODE=$1 API_PORT=$2 BFF_PORT=$3 BFF_HOST=${BFF_HOST:-0.0.0.0} OTHER_BFF_ORIGIN=http://127.0.0.1:$4
  export CDC_GROUP="aethron-$prefix"
  export CONNECT_STATUS_URL=http://127.0.0.1:38083/connectors/${prefix}_$1/status
  export API_BASE_URL=http://127.0.0.1:$2 DATABASE_URL=postgres://postgres@127.0.0.1:35432/${prefix}_$1
  export REDIS_URL=redis://127.0.0.1:36379/$redis_db KAFKA_BROKERS=127.0.0.1:39092 MONGO_URL=mongodb://127.0.0.1:37087/${prefix}_$1
  export SKIP_BUILD=1 STORE=postgres API_SERVICE_KEY="$(cat ${secrets}/$1-api)" JWT_SECRET="$(cat ${secrets}/$1-jwt)" TELEMETRY_API_KEY="$(cat ${secrets}/$1-telemetry)"
  if [[ $1 == live ]];then
    export BFF_USERS="$(node -e 'console.log(JSON.stringify([{id:"local-supervisor",name:"Supervisor",role:"supervisor",email:"supervisor@localhost",password:require("fs").readFileSync(process.argv[1],"utf8").trim()}]))' "$secrets/live-password")"
  else
    unset BFF_USERS
    if [[ $(docker compose exec -T pg psql -U postgres -d ${prefix}_simulation -Atc 'SELECT count(*) FROM locations') == 0 ]];then node --import tsx apps/simulator/src/seed.ts;fi
  fi
  exec bash scripts/dev.sh
}
if [[ $prefix == qa ]]; then base=4700; else base=4600; fi
launch simulation $base $((base+1)) $((base+11)) &
sim=$!
launch live $((base+10)) $((base+11)) $((base+1)) &
live=$!
trap 'kill "$sim" "$live" 2>/dev/null || true' EXIT
wait -n "$sim" "$live"
