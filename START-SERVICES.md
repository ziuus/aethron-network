# SupplyChain Sentinel — Service Startup Guide

**Purpose**: Step-by-step commands to start all services for runtime verification  
**Date**: 2026-12-12

---

## Quick Start (3 Commands)

```bash
# Terminal 1: Infrastructure
cd "/home/zius/Projects/ICTAK hackathon/Supplychain" && docker-compose up

# Terminal 2 (after infrastructure is ready): Application
cd "/home/zius/Projects/ICTAK hackathon/Supplychain" && npm run dev

# Terminal 3 (optional): Web UI development server
cd "/home/zius/Projects/ICTAK hackathon/Supplychain/apps/web" && npm run dev
```

Then open browser to:
- **BFF**: `http://127.0.0.1:4420` (application endpoint)
- **API**: `http://127.0.0.1:4400` (metrics at `/metrics`)
- **Web Dev**: `http://localhost:5173` (if running Terminal 3)

---

## Detailed Startup Sequence

### Step 1: Infrastructure (Docker Compose)

```bash
cd "/home/zius/Projects/ICTAK hackathon/Supplychain"
docker-compose up
```

**Wait for these startup messages**:
```
sentinel-demo-pg-1       | database system is ready to accept connections
sentinel-demo-broker-1   | Started Kafka API on 0.0.0.0:9092
sentinel-demo-connect-1  | Kafka Connect started
sentinel-demo-mongo-1    | Waiting for connections
sentinel-demo-redis-1    | Ready to accept connections
```

**Verify infrastructure health** (new terminal):
```bash
# PostgreSQL
docker exec -it sentinel-demo-pg-1 psql -U postgres -d sentinel -c 'SELECT version();'

# Redpanda (Kafka)
docker exec -it sentinel-demo-broker-1 rpk cluster info

# MongoDB
docker exec -it sentinel-demo-mongo-1 mongosh --eval 'db.serverStatus().ok'

# Redis
docker exec -it sentinel-demo-redis-1 redis-cli PING
# Expected: PONG

# Debezium Connect
curl -s http://127.0.0.1:38083/ | jq '.version'
```

---

### Step 2: Seed Database (Optional but Recommended)

```bash
cd "/home/zius/Projects/ICTAK hackathon/Supplychain"
npm run seed
```

**Expected output**:
```
Seeded:
  3 hubs (HUB-N, HUB-S, HUB-E)
  10 requirements (various products, delivery windows)
  15 batches (allocated to hubs)
  5 vehicles (assigned routes)
  Initial snapshot version: 23
```

---

### Step 3: Application Services

```bash
cd "/home/zius/Projects/ICTAK hackathon/Supplychain"
npm run dev
```

**Expected output**:
```
Building web remotes...
  ✓ control-room built
  ✓ assurance built

Starting services...
API service listening on 127.0.0.1:4400 (store: postgres)
BFF service listening on 127.0.0.1:4420
```

**Verify services** (new terminal):
```bash
# API health check
curl -s http://127.0.0.1:4400/health | jq
# Expected: {"status":"ok","store":"postgres","version":X,"now":"2026-12-12T..."}

# BFF health check
curl -s http://127.0.0.1:4420/health | jq
# Expected: {"status":"ok","upstreamConnected":true}

# Check Prometheus metrics
curl -s http://127.0.0.1:4400/metrics | head -20
# Expected: sc_* metrics exposed
```

---

### Step 4: Configure Debezium CDC Connector

```bash
curl -X POST http://127.0.0.1:38083/connectors \
  -H "Content-Type: application/json" \
  -d @infra/connector.json
```

**Verify connector status**:
```bash
curl -s http://127.0.0.1:38083/connectors/sentinel-cdc/status | jq
# Expected: {"name":"sentinel-cdc","connector":{"state":"RUNNING"},...}
```

---

## Verification Commands

### Check All Services Running
```bash
# Docker containers
docker-compose ps
# Expected: 5 services Up

# Node processes
ps aux | grep -E '(node|tsx).*apps/(api|bff)'
# Expected: 2 processes (api and bff)
```

### Inject Test Telemetry
```bash
# Get API keys
API_KEY=$(cat .sentinel/4400)
TELEM_KEY=$(printf '%s' "$API_KEY" | openssl dgst -sha256 -r | cut -d' ' -f1)

# Send cold-chain event
curl -X POST http://127.0.0.1:4400/api/v1/telemetry \
  -H "x-api-key: $TELEM_KEY" \
  -H "content-type: application/json" \
  -d '{
    "eventId": "test-'$(date +%s)'",
    "source": "device",
    "shipmentId": "SHP-001",
    "observedAt": "'$(date -u +%Y-%m-%dT%H:%M:%SZ)'",
    "recordedAt": "'$(date -u +%Y-%m-%dT%H:%M:%SZ)'",
    "tempC": 5.2,
    "lat": 10.5,
    "lon": 76.2,
    "seq": 1
  }'

# Expected: HTTP 201 Created
```

### Trigger Orchestration Cycle
```bash
curl -X POST http://127.0.0.1:4400/api/v1/cycle \
  -H "x-service-key: $(cat .sentinel/4400)" | jq

# Expected: {"version":X,"plans":Y,"intents":Z}
```

### View Snapshot
```bash
curl -s -H "x-service-key: $(cat .sentinel/4400)" \
  http://127.0.0.1:4400/api/v1/snapshot | jq '.hubs | length'

# Expected: 3 (if seeded)
```

---

## Runtime Scenarios

### Compound Recovery Test
```bash
npm run compound
```

**Expected console output** (abbreviated):
```
✓ Cold-chain breach detected
✓ Quality hold applied
✓ Projected shortage: -48 units
✓ Multi-source recovery planned
✓ Secondary failure: vehicle stalled
✓ Reroute executed
✓ Replacement service verified: 120 units
✓ Original cargo preserved (held)
✓ Residual demand tracked: -72 units
✓ Acquisition draft generated
✓ Independent validation passed

COMPOUND RECOVERY: SUCCESS
```

### Simulate GPS Stall
```bash
# Inject 4 identical GPS coordinates 30s apart
for i in {1..4}; do
  curl -X POST http://127.0.0.1:4400/api/v1/telemetry \
    -H "x-api-key: $(cat .sentinel/4400 | openssl dgst -sha256 -r | cut -d' ' -f1)" \
    -H "content-type: application/json" \
    -d "{
      \"eventId\": \"gps-stall-$i\",
      \"source\": \"device\",
      \"shipmentId\": \"SHP-002\",
      \"observedAt\": \"$(date -u -d "+$((i*30)) seconds" +%Y-%m-%dT%H:%M:%SZ)\",
      \"recordedAt\": \"$(date -u +%Y-%m-%dT%H:%M:%SZ)\",
      \"tempC\": 4.0,
      \"lat\": 10.5,
      \"lon\": 76.2,
      \"seq\": $i
    }"
  sleep 1
done

# Verify incident detected
curl -s -H "x-service-key: $(cat .sentinel/4400)" \
  http://127.0.0.1:4400/api/v1/snapshot | \
  jq '.incidents[] | select(.kind=="vehicle_stalled")'
```

### Monitor Metrics
```bash
npm run monitor
```

**Expected output** (live stream):
```
{"ts":"2026-12-12T19:55:00Z","cycles":42,"telemetry":156,"plans":8,"incidents":2}
{"ts":"2026-12-12T19:55:30Z","cycles":43,"telemetry":159,"plans":8,"incidents":2}
...
```

---

## Shutdown Sequence

```bash
# Stop application services (Ctrl+C in Terminal 2)
# Or if backgrounded:
pkill -f 'node.*apps/api'
pkill -f 'node.*apps/bff'

# Stop infrastructure
docker-compose down

# Optional: Remove volumes (data will be lost)
docker-compose down -v
```

---

## Troubleshooting

### Port Already in Use
```bash
# Check what's using the ports
lsof -i :4400
lsof -i :4420
lsof -i :35432

# Kill if necessary
kill $(lsof -ti :4400)
```

### Database Connection Failed
```bash
# Check PostgreSQL is accessible
docker exec -it sentinel-demo-pg-1 psql -U postgres -d sentinel -c '\dt'

# Check if schema exists
docker exec -it sentinel-demo-pg-1 psql -U postgres -d sentinel -c '\d outbox'

# If missing, seed creates schema
npm run seed
```

### CDC Connector Failed
```bash
# Check connector logs
curl -s http://127.0.0.1:38083/connectors/sentinel-cdc/status | jq '.tasks[].trace'

# Delete and recreate connector
curl -X DELETE http://127.0.0.1:38083/connectors/sentinel-cdc
curl -X POST http://127.0.0.1:38083/connectors \
  -H "Content-Type: application/json" \
  -d @infra/connector.json
```

### API Returns 401 Unauthorized
```bash
# Session keys may be invalid or missing
rm -rf .sentinel/
npm run dev
# New keys will be generated
```

### WebSocket Not Connecting (BFF)
```bash
# Verify BFF can reach Kafka
docker logs sentinel-demo-broker-1 | grep -i error

# Check BFF logs for Kafka consumer errors
# Look in Terminal 2 output for connection errors
```

---

## Browser Access

### Application UI (via BFF)
**URL**: `http://127.0.0.1:4420`

**Login**: Select role (Supervisor, Planner, Driver, Observer)  
**Demo mode**: Automatic login, no actual auth required

**Tabs**:
- Overview: Dashboard with fulfillment status
- Alerts: Supervisor incident queue
- Inventory: Holdings, reorder thresholds
- Shipments: GPS tracking, temperature monitoring
- Demand: Requirements and service windows
- Recovery: Generated plans and decision details

### Metrics Endpoint
**URL**: `http://127.0.0.1:4400/metrics`

**Format**: Prometheus text exposition format

**Sample**:
```
sc_http_requests_total 142
sc_snapshot_version 25
sc_requirements_fulfilled 8
sc_requirements_total 10
sc_incidents_open 2
sc_stale_heartbeats 0
sc_cycles_total 45
sc_telemetry_events_total 203
```

### Debezium UI (if connector web UI installed)
**URL**: `http://127.0.0.1:38083`

Shows connector status, task metrics, offsets

---

## Performance Baselines

Expected metrics under light load (seeded demo):

| Metric | Expected Range | Alert Threshold |
|--------|---------------|-----------------|
| HTTP latency (p50) | 10-50ms | >500ms |
| HTTP latency (p99) | 50-200ms | >1000ms |
| Planning cycle time | 50-500ms | >2000ms |
| Telemetry rate | 1-10 events/s | <0.1 events/s (10m) |
| Fulfilment rate | 80-100% | <80% |
| Open incidents | 0-5 | >10 |
| Stale heartbeats | 0 | >0 (5m) |

---

## Next Steps

1. **Start all services** using commands above
2. **Verify health** using curl commands
3. **Run compound scenario** (`npm run compound`)
4. **Inject test telemetry** to verify ingestion
5. **Access web UI** at `http://127.0.0.1:4420`
6. **Inspect metrics** at `http://127.0.0.1:4400/metrics`
7. **Capture screenshots** for evidence folder
8. **Run final tests** (`npm run check`)
9. **Record demonstration video** per `submission/demo.md`
10. **Update acceptance audit** with verified runtime evidence

