# SupplyChain Sentinel — Runtime Verification Guide

**Date**: 2026-12-12  
**Purpose**: Comprehensive runtime verification after acceptance audit

---

## Prerequisites

1. **Docker Compose infrastructure** running (PostgreSQL, Redpanda, Debezium, MongoDB, Redis)
2. **API and BFF services** started via `npm run dev`
3. **Build artifacts** present (`npm run build:web` completed)
4. **Prometheus** configured to scrape `/metrics` endpoint

---

## Startup Commands (Execute in Separate Terminals)

### Terminal 1: Infrastructure
```bash
cd "/home/zius/Projects/ICTAK hackathon/Supplychain"
docker-compose up
```

**Expected output**:
- PostgreSQL listening on `127.0.0.1:35432`
- Redpanda Kafka on `127.0.0.1:39092`
- Debezium Connect on `127.0.0.1:38083`
- MongoDB on `127.0.0.1:37087`
- Redis on `127.0.0.1:36379`

**Verify infrastructure**:
```bash
# Check PostgreSQL
docker exec -it sentinel-demo-pg-1 psql -U postgres -d sentinel -c '\dt'

# Check Redpanda topics
docker exec -it sentinel-demo-broker-1 rpk topic list

# Check MongoDB
docker exec -it sentinel-demo-mongo-1 mongosh --eval 'db.adminCommand({listDatabases:1})'

# Check Redis
docker exec -it sentinel-demo-redis-1 redis-cli PING
```

---

### Terminal 2: Application Services
```bash
cd "/home/zius/Projects/ICTAK hackathon/Supplychain"
npm run dev
```

**Expected output**:
- API service: `authoritative API listening` on port 4400
- BFF service: `BFF listening` on port 4420
- Both services log `store: postgres` or `store: memory`

**Environment variables** (auto-configured by `scripts/session.sh`):
- `API_SERVICE_KEY`: Generated session key in `.sentinel/4400`
- `TELEMETRY_API_KEY`: SHA-256 derived from service key
- `JWT_SECRET`: Random session secret
- `DATABASE_URL`: `postgres://sc:sc@localhost:5432/supplychain`

---

### Terminal 3: Web Application
```bash
cd "/home/zius/Projects/ICTAK hackathon/Supplychain/apps/web"
npm run dev
```

**Expected output**:
- Vite dev server on `http://localhost:5173`
- Module federation remotes loaded
- HMR enabled

**Access**:
- Open browser to `http://localhost:5173`
- Control Room microfrontend loads at root
- Assurance microfrontend available via navigation

---

## Verification Checklist

### 1. Health Endpoints
```bash
# API health
curl -s http://127.0.0.1:4400/health | jq

# Expected: {"status":"ok","store":"postgres","version":0,"now":"2026-12-12T..."}

# BFF health
curl -s http://127.0.0.1:4420/health | jq

# Expected: {"status":"ok","upstreamConnected":true}
```

---

### 2. Prometheus Metrics
```bash
# API metrics endpoint
curl -s http://127.0.0.1:4400/metrics

# Expected metrics (sample):
# sc_http_requests_total 42
# sc_snapshot_version 15
# sc_requirements_fulfilled 8
# sc_requirements_total 10
# sc_incidents_open 2
# sc_stale_heartbeats 0
# sc_oldest_ping_seconds 45.3
# sc_cycles_total 23
# sc_telemetry_events_total 156
```

**Verify alert rules**:
```bash
# Validate Prometheus rule syntax (requires promtool)
promtool check rules infra/prometheus-rules.yml

# Expected: SUCCESS: 4 groups, 29 rules
```

---

### 3. Database Seed
```bash
npm run seed
```

**Expected**:
- 3 hubs created (HUB-N, HUB-S, HUB-E)
- 10+ requirements seeded
- 15+ batches allocated
- 5+ vehicles assigned
- Initial snapshot version > 0

**Verify via API**:
```bash
curl -s -H "x-service-key: $(cat .sentinel/4400)" \
  http://127.0.0.1:4400/api/v1/snapshot | jq '.hubs | length'

# Expected: 3
```

---

### 4. Telemetry Ingestion
```bash
# Send synthetic cold-chain event
curl -X POST http://127.0.0.1:4400/api/v1/telemetry \
  -H "x-api-key: $(cat .sentinel/4400 | openssl dgst -sha256 -r | cut -d' ' -f1)" \
  -H "content-type: application/json" \
  -d '{
    "eventId": "evt-test-001",
    "source": "device",
    "shipmentId": "SHP-001",
    "observedAt": "2026-12-12T10:00:00Z",
    "recordedAt": "2026-12-12T10:00:05Z",
    "tempC": 8.5,
    "lat": 10.5,
    "lon": 76.2,
    "seq": 1
  }'

# Expected: 201 Created
```

**Verify processing**:
```bash
# Check telemetry counter increased
curl -s http://127.0.0.1:4400/metrics | grep sc_telemetry_events_total

# Check CDC outbox forwarding
curl -s -H "x-service-key: $(cat .sentinel/4400)" \
  http://127.0.0.1:4400/api/v1/outbox | jq 'length'
```

---

### 5. Orchestration Cycle
```bash
# Trigger manual cycle
curl -X POST http://127.0.0.1:4400/api/v1/cycle \
  -H "x-service-key: $(cat .sentinel/4400)"

# Expected: {"version":X,"plans":Y,"intents":Z}
```

**Verify**:
- `sc_cycles_total` metric incremented
- New plans generated if incidents detected
- Dispatch intents created if validated

---

### 6. Compound Recovery Scenario
```bash
npm run compound
```

**Expected console output**:
```
✓ Initial state seeded (3 hubs, 10 requirements)
✓ Cold-chain breach detected (batch BAT-MILK-001 @ 12°C)
✓ Quality hold applied (BAT-MILK-001 ineligible)
✓ Projected shortage detected (REQ-HOSP-A-MILK -48 units @ 2026-11-13T17:00)
✓ Multi-source recovery planned (HUB-N 48u + HUB-S emergency 72u)
✓ Secondary failure injected (VEH-002 stalled)
✓ Reroute + reschedule executed (VEH-003 assigned)
✓ Replacement service verified (120 units on-time)
✓ Original cargo preserved (BAT-MILK-001 held for investigation)
✓ Residual demand tracked (72 units short, acquisition draft generated)
✓ Independent validation passed (all constraints satisfied)

COMPOUND RECOVERY: SUCCESS
```

---

### 7. Brief #15 Workflow Verification

#### GPS Tracking
```bash
# Inject stationary GPS pattern (60s threshold)
for i in {1..4}; do
  curl -X POST http://127.0.0.1:4400/api/v1/telemetry \
    -H "x-api-key: $(cat .sentinel/4400 | openssl dgst -sha256 -r | cut -d' ' -f1)" \
    -H "content-type: application/json" \
    -d "{
      \"eventId\": \"evt-gps-$i\",
      \"source\": \"device\",
      \"shipmentId\": \"SHP-002\",
      \"observedAt\": \"$(date -u -d "+$((i*30)) seconds" +%Y-%m-%dT%H:%M:%SZ)\",
      \"recordedAt\": \"$(date -u -d "+$((i*30+2)) seconds" +%Y-%m-%dT%H:%M:%SZ)\",
      \"tempC\": 4.0,
      \"lat\": 10.5,
      \"lon\": 76.2,
      \"seq\": $i
    }"
  sleep 1
done

# Verify stalled vehicle detection
curl -s -H "x-service-key: $(cat .sentinel/4400)" \
  http://127.0.0.1:4400/api/v1/snapshot | jq '.incidents[] | select(.kind=="vehicle_stalled")'

# Expected: Incident with shipmentId "SHP-002", reason "stationary 90s"
```

#### Temperature Monitoring
```bash
# Inject temperature excursion (breach threshold)
curl -X POST http://127.0.0.1:4400/api/v1/telemetry \
  -H "x-api-key: $(cat .sentinel/4400 | openssl dgst -sha256 -r | cut -d' ' -f1)" \
  -H "content-type: application/json" \
  -d '{
    "eventId": "evt-temp-breach",
    "source": "device",
    "shipmentId": "SHP-003",
    "observedAt": "'$(date -u +%Y-%m-%dT%H:%M:%SZ)'",
    "recordedAt": "'$(date -u +%Y-%m-%dT%H:%M:%SZ)'",
    "tempC": 11.5,
    "lat": 10.6,
    "lon": 76.3,
    "seq": 1
  }'

# Verify alert generation
curl -s -H "x-service-key: $(cat .sentinel/4400)" \
  http://127.0.0.1:4400/api/v1/snapshot | jq '.incidents[] | select(.kind=="cold_chain_breach")'

# Expected: Incident severity "critical", observed breach > 10°C
```

#### Low-Stock Reorder Drafts
```bash
# Simulate low stock scenario (reserve floor breach)
curl -s -H "x-service-key: $(cat .sentinel/4400)" \
  http://127.0.0.1:4400/api/v1/network | jq '.restocks'

# Expected: Array of draft purchase orders with nearestHub, estimatedCost, feasibility
# Example:
# [{
#   "requirementId": "REQ-001",
#   "productId": "PROD-MILK",
#   "qty": 240,
#   "nearestHub": "HUB-S",
#   "distance": 85.3,
#   "feasible": true,
#   "estimatedCost": 4800
# }]
```

#### Supervisor Escalation
Access web UI at `http://localhost:5173`, navigate to Alerts screen:
- **Green indicators**: Requirements on-track, no incidents
- **Red indicators**: Active incidents (temperature, delays, stalled vehicles)
- **Supervisor queue**: Incidents requiring acknowledgment
- **Acknowledge workflow**: Button triggers incident status update to "investigating"

---

### 8. UI Visual Inspection

#### Theme Verification
- **Primary color**: Orange (#FF6B35 or similar)
- **Status colors**:
  - Green: `#10B981` (healthy)
  - Yellow/Amber: `#F59E0B` (warning)
  - Red: `#EF4444` (critical)
  - Gray: `#6B7280` (unknown)

#### Mobile Layout (Android Emulator)
```bash
# Start Android emulator (if available)
emulator -avd Pixel_8_API_35 &

# Build and deploy native app
cd apps/native
npm run android
```

**Expected**:
- Responsive layout adapts to mobile viewport
- Touch targets ≥44dp
- Safe area insets respected
- Bottom navigation functional

#### Web Responsiveness
Test breakpoints in browser DevTools:
- **Mobile**: 375px (iPhone SE)
- **Tablet**: 768px (iPad)
- **Desktop**: 1280px+ (standard laptop)

**Verify**:
- No horizontal scroll
- Readable text (≥16px body)
- Tap targets accessible
- Navigation menu collapse/expand

---

### 9. Event Streaming & CDC

#### Debezium Connector Status
```bash
curl -s http://127.0.0.1:38083/connectors/sentinel-cdc/status | jq

# Expected: {"name":"sentinel-cdc","connector":{"state":"RUNNING"},"tasks":[{"id":0,"state":"RUNNING"}]}
```

#### Kafka Topic Verification
```bash
docker exec -it sentinel-demo-broker-1 rpk topic list

# Expected topics:
# - sentinel.public.outbox (CDC capture)
# - connect-config
# - connect-offset
# - connect-status
```

#### WebSocket Push (BFF)
```bash
# Connect to WebSocket endpoint (requires wscat or similar)
wscat -c ws://127.0.0.1:4420/live

# Expected: Real-time event stream as changes occur
# {"type":"snapshot_updated","version":42}
# {"type":"incident_created","incidentId":"INC-001"}
```

---

### 10. Security Scan Results
```bash
npm run scan

# Expected output:
# [Semgrep] 0 blocking findings
# [npm audit] 0 high-severity vulnerabilities
# [SQL injection] No parameterized query violations
# [Authentication] Service key validation present
```

---

### 11. Cross-Platform Build Verification

#### Web Build
```bash
npm run build:web

# Verify outputs
ls -lh apps/web/dist/
ls -lh apps/web/remotes/control-room/dist/
ls -lh apps/web/remotes/assurance/dist/

# Expected: Minified JS/CSS bundles, assets, index.html
```

#### Native Build (Android)
```bash
cd apps/native
npm run build:android

# Expected: apps/native/dist/app-release.apk (~1.6MB)
```

#### Native Export (iOS)
```bash
cd apps/native
npx expo export --platform ios

# Expected: apps/native/dist/ with iOS bundle
```

---

### 12. Test Suite
```bash
npm test

# Expected: 52/52 tests PASS (2-3 seconds runtime)
```

**Coverage areas**:
- Domain oracles (8 recovery skills)
- Validation logic (feasibility, authorization)
- Reservation concurrency (optimistic locking)
- Objective comparison (lexicographic ordering)
- Donor protection (floor enforcement)
- Time-sensitive windows (deadline miss detection)

---

### 13. Performance Benchmarks
```bash
npm run monitor

# Monitor metrics over 60s:
# - HTTP latency (target: <500ms p99)
# - Planning cycle time (target: <2s)
# - Telemetry throughput (baseline: 1-10 events/s)
# - WebSocket push delay (target: <100ms)
```

---

## Expected Runtime Evidence

### Screenshots to Capture
1. **Dashboard** (Control Room): Requirements grid, fulfillment status, incident count
2. **Alerts Screen**: Active incidents with severity badges, supervisor queue
3. **Inventory View**: Holdings by location, reorder thresholds, transferable surplus
4. **Network View**: Hub map, vehicle locations, shipment routes
5. **Prometheus Metrics**: `/metrics` endpoint showing all counters/gauges
6. **Alert Manager**: Configured rules, active alerts (if any)
7. **Docker Compose**: All 5 services running (`docker-compose ps`)
8. **Mobile Native**: Android app screenshots on emulator

### Log Evidence
- API startup logs showing PostgreSQL connection
- BFF logs showing Kafka consumer group join
- Debezium Connect logs showing CDC snapshot completion
- Web console showing successful module federation loads

### Metric Evidence
- `sc_requirements_fulfilled` / `sc_requirements_total` ratio
- `sc_cycles_total` incrementing over time
- `sc_telemetry_events_total` increasing with injected events
- `sc_incidents_open` matching dashboard incident count
- `sc_stale_heartbeats` = 0 when all vehicles reporting

---

## Known Limitations

1. **Prometheus alert rules** configured but require Prometheus server installation to test actual alert evaluation
2. **Long-running services** cannot be started directly by AI agent (tool constraint)
3. **Browser automation** requires manual DevTools inspection or Puppeteer scripting
4. **Android emulator** may not be available on all development machines
5. **Debezium CDC** requires PostgreSQL logical replication slot creation on first run

---

## Success Criteria

✅ All 5 infrastructure services running (Docker Compose)  
✅ API and BFF responding to health checks  
✅ Prometheus metrics exposed with expected values  
✅ Telemetry ingestion working (201 responses, counter incrementing)  
✅ Orchestration cycles executing (plans generated, validated, dispatched)  
✅ Compound recovery scenario completes successfully  
✅ UI loads in browser with correct orange theme  
✅ Mobile layout renders correctly  
✅ All 52 tests passing  
✅ Security scans report zero blocking issues  
✅ Builds complete without errors (web + native)

---

## Troubleshooting

### Infrastructure Won't Start
```bash
# Check Docker daemon
docker info

# Reset volumes if corrupted
docker-compose down -v
docker-compose up
```

### API Returns 401 Unauthorized
```bash
# Regenerate session key
rm .sentinel/*
npm run dev
```

### BFF Can't Connect to Kafka
```bash
# Verify Redpanda broker
docker exec -it sentinel-demo-broker-1 rpk cluster info

# Check Debezium connector
curl http://127.0.0.1:38083/connectors
```

### Tests Fail
```bash
# Clean build
rm -rf node_modules apps/*/node_modules packages/*/node_modules
npm install
npm test
```

---

## Next Steps After Verification

1. **Record demonstration video** per `submission/demo.md` script
2. **Capture runtime screenshots** for evidence folder
3. **Update PowerPoint** with actual metrics/screenshots
4. **Final acceptance audit** amendment with verified runtime evidence
5. **Confirm submission deadline** with hackathon organizers
6. **Push to GitHub** (if authorized)
7. **Submit to hackathon platform** (if deadline valid)

