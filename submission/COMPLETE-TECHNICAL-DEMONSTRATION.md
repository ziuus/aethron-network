# Aethron Network · Technical demonstration

**AY-thron** · Adaptive Supply Chain Intelligence & Agentic Recovery
**Intelligence in motion.**

A clinic orders 120 refrigerated doses. If its truck gets too warm, the clinic still needs 120 usable doses. Aethron tracks the order, checks other sources and records what was actually verified.

**30-second opening.** “A location pin can tell us where a truck is. A clinic needs to know how many safe doses will arrive before its deadline. Aethron connects drivers, dispatchers, warehouses and supervisors around that question. When a shipment fails, the engine checks alternative stock, deadlines and transport capacity. People approve the response. In this exercise, the team recovers 48 doses and can see exactly why 72 are still outstanding.”

## Before recording

Use the [deck](Aethron-Network.pptx) first. The handbook requires the participant’s own voice over every slide and the subsequent application demonstration. It gives no video duration cap. The included [browser recording](evidence/environments/environments-walkthrough.webm) is silent rehearsal evidence. Keep the credential terminal and account creation results off camera. Use only synthetic records when projecting infrastructure.

1. Use Linux, Node 22, npm, Docker Compose v2, curl and OpenSSL. Run the following at the repository root as a non-root user. Compose services trust local connections. Keep them on loopback.
2. Keep terminal A open. Run terminal B commands in a second shell in the same checkout. A clean clone needs no copied .env or credential files.
3. Open the deck, Live at http://127.0.0.1:4611, Simulation at http://127.0.0.1:4601, the [Actions page](https://github.com/ziuus/aethron-network/actions), and browser developer tools on Network → WS. Do not expose the socket request URL. It contains a session token.

```bash
# Terminal A
npm ci
npm run infra:up
bash scripts/environments.sh
```

```bash
# Terminal B
docker compose ps
curl -fsS http://127.0.0.1:4611/ready
curl -fsS http://127.0.0.1:4601/ready
# Privately, before recording
cat .sentinel/live-password
```

Expect pg, broker, connect, redis and mongo running. Both readiness responses should report ready, with API, cache, consumer, connector and archive checks true. Startup retries while PostgreSQL and Connect warm up. Stop the foreground app with Ctrl+C. Use `docker compose stop` only when finished with the local infrastructure. Keep volumes and .sentinel intact.

## 1 · Present all slides

**1. Aethron Network**

Aethron, pronounced AY-thron, helps a logistics team protect the order behind each truck. I will follow one clinic delivery through a temperature excursion, a replacement decision and a verified receipt.

**2. A clinic needs 120 usable doses**

The number on a truck manifest is not the number the clinic can use. A recorded excursion changes eligibility. A later normal reading cannot release a quality hold. The screen shows the sample history in Simulation.

**3. Four roles share one delivery**

In a separate Live test, a supervisor created staff accounts and assigned warehouse sites. A warehouse operator entered 84 kg. Dispatch assigned 30 kg. The driver saw GPS, ETA and 5 °C on the trip map. The destination verified 30 kg and 54 kg remained at origin.

**4. Live Operations and Simulation**

The isometric 3D entry screen separates Simulation (`http://localhost:4601`) and Live Operations (`http://localhost:4611`). Live uses the system clock. Simulation advances a controlled clock and supplies synthetic events. Each environment has its own database, signing key, cache namespace, outbox topic and archive. External fleet and automatic receipt adapters are unavailable.

**5. How the Aethron Engine responds**

The feedback loop starts from a versioned snapshot. Replanning runs on accepted telemetry and operational changes. A minute timer checks Live time boundaries. A plan can still leave a shortfall. No language model or paid routing provider makes this decision.

**6. Eight skills shape recovery plans**

These are typed capabilities in one deterministic engine. The example reallocation selects eligible stock for the clinic. Some actions require investigation or human confirmation. The engine does not send a purchase order to an external supplier.

**7. Safety takes priority over cost**

For each requirement, the projected gap is the positive remainder after eligible in-window coverage. The planner evaluates bounded scenarios and compares the worst value for each objective in order. A lower cost cannot offset a higher safety loss. This search does not guarantee a global optimum.

**8. A plan needs approval before dispatch**

The assurance remote explains actions and validation. The API locks the revision and uses stock and resource checks. A stale snapshot cannot authorize dispatch. An execution replay earns no second receipt. Live blocks physical dispatch without an adapter.

**9. The clinic still needs 72 doses**

The 48-dose proposal became service only after the simulated receipt passed the accounting path. The database stored 48 served against 120 requested. This is a measured sandbox result, not a field trial.

**10. A second disruption tests the backup**

This separate hospital exercise changes the availability of backup transport. The three outcomes are alternative runs, not cumulative receipts. A monitoring-only approach reports risk. A nearest-hub draft proposes stock. Neither by itself proves delivery. No measured uplift over an external product is claimed.

**11. One client model serves web and mobile**

Criteria 1 to 3. React Native Web and Expo reuse screens, session and data logic. Browser-specific maps stay in the web workspace, including the Driver 3D OSRM turn-by-turn navigation view (`Quicksand` + `JetBrains Mono` typography). The screenshot is Chromium. Web, Android and iOS exports passed. On an Android API 35 emulator, Expo Go opened My Delivery and started SH-2. An iOS runtime remains unverified.

**12. How a committed change reaches the team**

Criteria 4 to 6. PostgreSQL holds authoritative state. Debezium reads the write-ahead log. The BFF archives a document by topic, partition and offset before notifying clients. REST reads use an environment, role and version key. A cache outage leaves a process-local fallback.

**13. One cold reading produced seven traced events**

Simulation received 12 °C for SH-1. PostgreSQL IDs 361 through 367 matched partition zero offsets 360 through 366. The dashboard cache returned MISS, HIT and then MISS after CDC. IDs correlate this run better than mixed simulation and host timestamps.

**14. Engineering checks and measured latency**

Criterion 7. The benchmark ran 100 warm samples after ten warmups and produced one decision signature. It excludes network and persistence. Gitleaks and four local Semgrep rules found no issues in the scans. The dependency audit still reports three moderate findings through Expo fingerprinting.

**15. A controlled outage triggered an alert**

Criterion 8. A disposable service on port 4630 was the only failure target. Show the actual alert response, then request latency counters, planner duration and the BFF readiness checks. The old alert identifier remains for compatibility.

**16. Proposed deployment and failover**

Criterion 9 is theoretical. Scale readers behind a load balancer, isolate hot networks, fence the old writer before failover and fan out invalidations to every BFF. Rehearse point-in-time recovery and measure recovery objectives before promising availability. Local Compose runs single instances.

**17. Proposed integration with legacy systems**

Criterion 10 is theoretical. Translate versioned schemas and units at the gateway. Use mutually authenticated transport and least-privilege identities. Deduplicate retries and reconcile against the legacy owner. A transport acknowledgment alone cannot prove usable delivery.

**18. What the demonstration proves**

Start with Live login, switch to Simulation and demonstrate the cold-chain scenario. The project demonstrates an integrated local system. Production needs identity lifecycle management, hardened infrastructure, physical adapters and native runtime testing.

## 2 · Show the people and the ledger

### Live Operations

The launcher bootstraps only **supervisor@localhost**. All four roles sign in on the same page. The role names explain access. Clicking a label cannot grant it. A new account requires a supervisor and a real password. Use a separate rehearsal database to avoid writing test records to an operator network.

```bash
# Optional separate pair, after the normal web build
AETHRON_REHEARSAL=1 SKIP_BUILD=1 bash scripts/environments.sh
# Privately in another shell
cat .sentinel/qa/live-password
```

This starts QA Live on 4711 and QA Simulation on 4701. These databases persist across restarts. Use unique IDs on repeat runs. The following test uses entered readings and a human receiving inspection. No truck or sensor is connected. Turn off recording whenever a credential is visible.

1. Open http://127.0.0.1:4711 and sign in as the bootstrap supervisor. Use **Set up operations** or **Operations** in the header. At narrow widths use the plus button. Choose **Location**, enter ALP, Aluva, hub, Kerala, 10.10, 76.35, 4500 kg, four docks. Save. Repeat with KO, Kochi, 9.97, 76.28. Choose **Product**, enter MED, Cold pack, kg, pharma, 2 and 8 °C, 48 hours, 250 minor units. Choose **Vehicle**, enter KA12, Reefer 12, ALP, 250 kg, cost 400, check Refrigerated and retain the UTC interval. Select **Demand**, enter ORD-4, Clinic, KO, MED, 30 and the default window. The ledger now has an open requirement.
2. Open **Operations → Team**. Create a driver, a dispatcher and two Warehouse Managers, one for ALP and one for KO. Supply each person’s name and distinct work email. Select the warehouse location for each manager. Click **Create account** and give the generated password privately to that person. Dismiss the one-time display. Use separate browser profiles or sign out between identities. The BFF checks configured accounts first, then the protected API verifies a salted scrypt hash in PostgreSQL. It signs the stored identity and permission set. The browser cannot select its own Live role.
3. Sign in as the ALP manager. Choose **Add stock → Batch**. Enter LOT-1, ALP, MED, lot A1, quantity 84, cost 120, available. Keep production and expiry defaults. Inspect **Stock**, **Transfers** and **Replenishment**. The originating location has 84 kg. As dispatcher choose **Assign trip → Shipment**. Set TRP-8, ALP → KO, KA12, the new driver, LOT-1, 30 kg, 26 km. Keep the default departure and ETA. Assignment moves 30 kg into trip custody and leaves 54 kg. Physical delivery remains unverified.
4. As driver open the trip and click **Start trip**. As dispatcher choose **Assign trip → Telemetry**, TRP-8, 10.082, 76.312, 5 °C, then **Send reading**. Reopen the driver workspace if needed. Confirm position, ETA, vehicle and temperature. Zoom and recenter. The line is schematic. Choose **Report an issue → Delay → Send report**. Inspect Alerts and Assurance as supervisor. Driver instructions depend on the authorized action for this shipment. A separate stock transfer does not change its destination.
5. As driver click **Mark arrived at dock**. Show the pending inspection before switching to the KO manager. Open **Inventory → Transfers → Verify receipt (30)** after checking eligibility. The observed run served 30 of 30. The source retained 54. For a separate authorization case, add a refrigerated vehicle VAN-2 at ALP, 180 kg, cost 4, and a critical 12 kg demand at KO. In Recovery inspect the validated proposal and select **Reserve → Authorize**. These calls returned HTTP 200. The physical dispatch adapter is unavailable and returns 409. Never claim a real carrier received those instructions.

The [Live captures](evidence/current/) show these roles on the isolated QA pair. UI-created warehouse accounts have site-restricted batch and receiving writes. Existing configuration-based buyers retain their original access. The directory offers provisioning, without a reset or revocation console. Secure identity lifecycle management remains deployment work.

### Simulation

1. Select **Live Operations → Open simulation** in the supervisor header, or **Try Simulation** on the entry page. Choose **Supervisor** once. A sandbox session opens Command Center. Switch roles from Profile or use separate private sessions. Observe **Dispatcher** fleet tracking, **Warehouse Manager** inventory and **Driver** assigned deliveries. Return to Supervisor.
2. Open **Demo → Reset demo → Confirm reset**. Wait for the reset confirmation. Click **+15 min**. The sandbox clock advances and the backend publishes changes. In developer tools select a WebSocket message and show its type and version. The map uses synthetic positions. Avoid presenting schematic distance as a road-provider estimate.
3. In Demo run **Shipment delay** then **Temperature rise**. Open **Shipments**, select the held SH-1 and compare the trace with the product range. In **Alerts** inspect the affected demand. A later in-range reading cannot clear the hold. Open **Inventory → Replenishment** and inspect the proposed donor and skipped hubs. This records an internal draft. An external PO is never sent automatically.
4. Open **Recovery**. Select the recommended 48-dose option. Open **Decision details** to show resource claims and expected service. Verify validation, click **Reserve**, then **Authorize**. A dispatcher can complete **Dispatch → Execute** in Simulation. The recorded browser run used the permitted supervisor gates. The API rehearsal uses separate supervisor and dispatcher identities. Show **Overview → Deliveries** with 48 / 120 doses and 72 short. Open **Assurance → Telemetry** for gateway state, then **Control room**. Do not inject another change while demonstrating approval unless testing staleness.
5. Demonstrate a further vehicle failure, then inspect the new snapshot version before acting. For a controlled comparison use **Demo → Compare backup options** or `npm run compound`. The separate 500-dose hospital exercise reports 100 verified at baseline, 500 with backup, and 400 with constrained backup. These are separate outcomes. Finish with **Reset demo → Confirm reset**.

**How to explain the decision.** Monitoring identifies the breach. A nearest-eligible-source search sorts by estimated distance and checks surplus, expiry and timing. A draft alone earns zero verified service. Aethron evaluates feasible combinations across requirements before proposing a transfer. In the recorded exercise 48 doses reached verified status. No controlled comparative field trial was performed.

## 3 · Follow an event across services

Use the primary pair. The following commands reset **Simulation**. Run the empty-Live tests before entering any real data. They assert that the primary Live ledger and archive are empty. Never erase active records to satisfy a test.

```bash
node scripts/rehearse-e2e.mjs
npm ci --prefix proofs
(cd proofs && npx playwright-core install ffmpeg)
CHROMIUM=/usr/bin/chromium node scripts/env-verify.mjs
node scripts/trace-recovery.mjs
```

The first script checks all four roles, permission denials, execution replay, the compound comparison and environment isolation. Expect 25/25 on a clean pair. The second records browser actions, including the switch, receipt totals, Assurance and mobile width. It overwrites local rehearsal captures. The third posts a 12 °C synthetic reading directly to the Simulation API, bypassing the BFF command path. It checks duplicate rejection and matches seven WebSocket events to the outbox and archive. It leaves the result visible. Run one script at a time.

| Observed outbox ID | Topic partition 0 offset | Event | Meaning |
|---|---|---|---|
|361|360|telemetry.ingested|SH-1 entered quality hold|
|362|361|plan.proposed|Cycle v198 assessed replacement stock|
|363|362|plan.reserved|Stock and resource claims committed|
|364|363|plan.authorized|Approval persisted|
|365|364|plan.dispatched|Simulation issued an intent|
|366|365|requirement.updated|R-VAX received service credit|
|367|366|plan.verified|Execution recorded the verified outcome|

Use the IDs printed on your run. The recorded UUID is f918b23e-0a98-4826-a965-62198528d673. [Trace payloads](evidence/current/trace.jsonl) include the plan key and timestamps. The outbox row ID becomes the frame version. MongoDB uses topic, partition and offset as its unique key. Match aggregate IDs and event order between stages. Offset and row ID need not differ by one. There is no universal trace ID. Device time, sandbox event time and host commit time can differ. The cache sequence was MISS, HIT, MISS. The final MISS followed CDC with no intermediate browser reader.

### Inspect the database and stream

```bash
docker compose exec -T pg psql -U postgres -d sentinel_simulation <<'SQL'
SELECT mode, simulated_at FROM operating_environment;
SELECT id,status,temperature_c,quality_hold FROM shipments WHERE id='SH-1';
SELECT batch_id,location_id,on_hand,reserved,encumbered,unavailable FROM holdings LIMIT 8;
SELECT id,qty_requested,served_qty FROM requirements WHERE id='R-VAX';
SELECT id,status,plan->'reservation',plan->'authorization' FROM plans WHERE status='verified' LIMIT 1;
SELECT * FROM resource_claims LIMIT 2;
SELECT revision,requirement_id,draft FROM purchase_drafts ORDER BY revision DESC LIMIT 5;
SELECT id,key,payload->>'type',payload->>'occurredAt' FROM outbox ORDER BY id DESC LIMIT 12;
SELECT slot_name,active,confirmed_flush_lsn FROM pg_replication_slots;
SQL
curl -fsS localhost:38083/connectors/sentinel_simulation/status
docker compose exec -T broker rpk topic list
docker compose exec -T broker rpk group describe aethron-sentinel:simulation
docker compose exec -T broker rpk topic consume sentinel_simulation.public.outbox -o 360 -n 1 -f '%o %v'
docker compose exec -T mongo mongosh --quiet sentinel_simulation --eval 'printjson(db.history_simulation.find().sort({version:-1}).limit(3).toArray())'
docker compose exec -T redis redis-cli --scan --pattern 'bff:simulation:*'
curl -fsS localhost:4600/metrics
curl -fsS localhost:4601/ready
```

Replace 360 with your own offset. Show the connector task RUNNING, an active replication slot, the Redpanda group assignment and actual lag if available. Show MongoDB’s document key and frame version. No lag value means unknown. The archive survives scenario reset. Redis keys expire and may disappear before inspection. Reload the dashboard twice and inspect x-cache. A progress notification named command.completed is not CDC evidence. The API logs in terminal A include request ID, path, response code and duration. The BFF redacts the URL to protect socket tokens.

### Metrics and controlled failure

```bash
promtool check rules infra/prometheus-rules.yml
bash scripts/alert-proof.sh
# From a second terminal while the test runs
curl -fsS localhost:4631/api/v1/alerts
curl -fsS localhost:4631/api/v1/targets
curl -fsSG localhost:4631/api/v1/query --data-urlencode 'query=up{job="sentinel-api"}'
curl -fsSG localhost:4631/api/v1/query --data-urlencode 'query=sc_planning_last_seconds'
curl -fsSG localhost:4631/api/v1/query --data-urlencode 'query=sc_stale_heartbeats'
curl -fsSG localhost:4631/api/v1/query --data-urlencode 'query=sc_plan_execution_errors_total'
```

Install Prometheus and promtool on PATH first. The script owns a disposable memory API on 4630 and Prometheus on 4631. It stops only that API and waits for actual evaluations. The measured sequence was inactive → pending → firing → inactive. Show [the alert states](evidence/current/alerts.jsonl). The local Prometheus binary lacked the bundled web UI, so the screenshots show its JSON API. These endpoints disappear when the script exits. An absent target yields no application metric. Use port 4600/metrics for the active Simulation counters. Explain the difference between a business escalation in Alerts and an infrastructure rule. No external paging service is configured.

### Repeatable engineering checks

```bash
npm run check
npm run build:web
npm run benchmark
(cd apps/native && CI=1 EXPO_OFFLINE=1 npx expo export --platform all --max-workers 2)
npm run scan
gitleaks git --log-opts=--all --redact --no-banner
semgrep scan --config infra/semgrep.yml --metrics=off apps packages scripts
git ls-remote --symref origin HEAD
gh run list --branch main --limit 3
```

Install Gitleaks and Semgrep first. Expect 68 tests in nine files, two web remotes, and three export targets. Check the current commit on Actions. Four local Semgrep rules are a narrow static check. The workflow runs checkout, Node 22, npm ci, typecheck, ESLint, Vitest, web build, audit and Gitleaks. It does not run a full browser or native suite. Treat a pending workflow as pending.

### Android rehearsal

Use a disposable API 35 emulator with compatible Expo Go installed. Set SERIAL to that emulator, never a personal device by accident. In this test Expo Go was 58.0.6.

```bash
adb devices
SERIAL=emulator-5582
adb -s "$SERIAL" reverse tcp:8094 tcp:8094
adb -s "$SERIAL" reverse tcp:4601 tcp:4601
cd apps/native
EXPO_PUBLIC_API_URL=http://127.0.0.1:4601 npx expo start --localhost --port 8094
# Second terminal
adb -s emulator-5582 shell am start -a android.intent.action.VIEW -d exp://127.0.0.1:8094 host.exp.exponent
```

Tap **Driver**. Show SH-1 temperature and destination, select SH-2 and tap **Start**. This changed Planned to In Transit on the emulator. The mobile browser has a geographic map. The native screen shows delivery coordinates and route information. No equivalent interactive native map or iOS runtime was verified. Metro warned that offline asset resolution timed out. The interface and trip start still worked.

## 4 · Technology inventory and design choices

Versions below come from the lockfile and local Compose images. Alternatives describe trade-offs, not products benchmarked during this exercise.

| Component and source | Responsibility and reason | Alternative, limits and failure behavior |
|---|---|---|
| React 19.3.0, React Native 0.88.2, RN Web 0.21.4, Expo 58.1.3 · apps/native, packages/ui | Shared client, session, domain contracts and screens. Build the native entry and open the same BFF. | Independent clients allow deeper device integration at the cost of duplicated rules. Platform-specific visuals still differ. |
| Vite 8.4.2 · apps/web/src/main.ts and remotes | The shell mounts independently built Control Room and Assurance modules. Open Assurance and inspect the loaded JS request. | A single bundle simplifies deployment. A missing remote here leaves retry UI. Separate builds still share contracts. |
| ECharts 6.1.0, MapLibre GL 6.22.0, deck.gl core 9.4.2, React Flow 11.11.4, Motion 15.0.2 · apps/web | Explore geography, curves, flows and plan dependencies. Click a shipment to inspect its samples. | Plain tables need less GPU work. Network or WebGL loss can force a schematic view. Hosted tiles require an outbound connection. |
| Fastify 5.12.9, Zod 4.6.7, ws 8.23.2 · apps/bff and apps/api | REST commands, checked inputs, signed sessions and low-latency refresh. The BFF checks roles and the API checks actor and state. | GraphQL offers selectable fields. REST keeps commands explicit. Invalid input, missing login, denied access and state conflicts produce 400, 401, 403 and 409 respectively. |
| PostgreSQL 17.7, pg 8.23.1 · infra/db/schema.sql, pg-store.ts | One revision lock coordinates holdings, reservations and the transactional outbox. Inspect SQL above. | Per-item locking could increase concurrency but complicates cross-order consistency. A failed transaction rolls back. One revision lock limits write throughput. |
| Redis 7.4.7, client 6.4.0 · apps/bff/src/cache.ts | Cache snapshots by role, mode and generation. Inspect response headers. | Local memory fallback preserves reads but is process-specific. Restart after restoring Redis. Readiness distinguishes degradation. |
| Debezium Connect 3.3.1.Final, Redpanda v25.2.9, KafkaJS 2.2.4 · infra/connector.json, apps/bff/src/events.ts | WAL capture and durable Kafka-compatible delivery decouple commands from projections. Inspect slot, offsets and group membership. | Polling is simpler but adds database work. During outages watch lag and retained WAL. Restore the consumer, then reconcile from the ledger. |
| MongoDB 7.0.26, client 7.10.0 · events.ts | Idempotent event archive keyed by topic, partition and offset. Query the history collection. | A SQL history table would reduce service count. Archive failure can stall consumption. Duplicate delivery is possible. |
| Aethron Engine · packages/domain/src | Projection, incident detection, bounded composition, conflict checks, independent validation and reconciliation are pure functions. | A global solver would need a different optimality and latency analysis. Deterministic search gives inspectable, reproducible decisions within explicit bounds. |
| Prometheus · infra/prometheus-rules.yml and scripts/alert-proof.sh | Scraped metrics and evaluated alert rules. The controlled outage is reproducible. | Log-only monitoring would require manual detection. No hosted dashboards, tracing backend or paging service is implied. |
| TypeScript 5.9.3, ESLint 9.39.4, Vitest 5.1.2, Gitleaks, Semgrep and GitHub Actions | Run the commands above and show CI logs. Tests cover safety, authorization, idempotency and database behavior. | Automated checks do not replace human review, penetration testing or load and recovery exercises. |

**Accounting.** Free stock starts with on-hand minus unavailable, encumbered and reserved quantities. A donor must also protect local commitments. The deadline gap is the positive portion of required quantity left after eligible coverage. The engine evaluates candidate effects on the network and compares severe harm, critical demand, protected breaches, unmet demand, on-time-in-full misses, exposure, cost and churn in that order. It uses deterministic ties. Expired, held or already committed cargo is excluded. A draft with no eligible source is a gap explanation, not a purchasable quantity. Proposals, reservations and verified service have different meanings.

**Operations.** Automatic evaluation runs after accepted telemetry, records, trip changes, receipt and execution. A single Live minute timer checks whether time bands, availability, expiry or freshness changed. This bounds repeated work on an unchanged network. It is not a durable scheduler. Check API logs after failures. Re-read the snapshot before retrying a state conflict. Never replay an external dispatch blindly. PostgreSQL owns recovery state. Back up the ledger, protect signing keys separately, preserve replication offsets and test restoration in an isolated database before cutover. Use the [operations notes](../docs/operations.md).

## 5 · Questions, recovery and handoff

**Why deterministic intelligence?** Operators need repeatable decisions and explicit exclusions. The system observes a change, evaluates alternatives, applies permissions, measures verified service and reassesses. Search limits mean there may be a better unexamined alternative.

**Does the map prove road routing?** No. Position samples are evidence of recorded positions. Straight connections are schematic. No carrier, supplier, route service or physical sensor is assumed connected.

**What if two people reserve the same stock?** The store locks the revision and rechecks quantities and resource claims. A stale proposal must be reconsidered. Duplicate execution cannot earn more credit.

**Can a driver claim another vehicle?** Assignment uses the signed account subject. Driver endpoints filter by it and reject unrelated commands. The Live page offers no self-assigned permissions.

**Why two databases?** PostgreSQL controls transactions. MongoDB stores a replay-tolerant history of changes. The Live and Simulation instances use distinct logical databases, topics, cache keys and keys for signing sessions. Simulation is shared within a running pair, not a per-browser private tenant.

**What if a demo breaks?** If a connector is starting, check its task and wait for readiness. If another consumer has the topic, inspect group assignment. For a stale session sign out, return to the correct port and sign in again. If no plan appears, check the current requirement and stock. If an offline map falls back, demonstrate the recorded coordinates. If a check requires an empty Live database, use a fresh installation, never a destructive reset. The UI reset affects only Simulation.

**Finish the recording.** Present all slides, switch to the product, narrate the business outcome and trace, show the actual CI run and disclose remaining limitations. Review the video for passwords, JWTs and browser history. Upload the editable presentation, your narrated video and the accessible repository link. Verify access in a signed-out browser. Confirm the applicable deadline with the organizer. The handbook specifies November 13 at 5 PM and disallows later changes, with no year printed.

---

## Adaptive Supply-Chain Network Reconfiguration (Primary Innovation)

Aethron Network's core innovation is **deterministic, requirement-centric network reconfiguration** — not just shipment tracking or isolated route alerts:

1. **Existing Deterministic Engine (`packages/domain/src/engine.ts`, `candidates.ts`):**
   - `runCycle()` (`engine.ts:72-160`) dynamically runs `detectAll()` → `buildPlanCandidates()` → `validatePlan()` → `competes()` across up to 12 incidents × 20 candidates with zero scenario-name hardcoding.
   - `buildPlanCandidates()` dynamically scans non-held batches, enforces `donorSurplus()` reserve floors, matches available vehicles (`findVehicle()`), and composes multi-skill plans (`reallocate`, `reroute`, `reschedule`, `acquire`, `split_combine`, `protect_restrict`, `reconcile`, `investigate`).
   - Secondary disruptions increment `snapshot.version` and trigger network-wide replanning across competing requirements (`incidentOrder()`).
2. **Newly Implemented Interactive Visualization (`apps/web/remotes/control-room/src/NetworkReconfigGraph.tsx`):**
   - Rendered directly inside the **Recovery** workspace above plan comparison (`Recovery.tsx`).
   - Visualizes disrupted shipments (`Held · 0 credit`, dashed red), eligible donor hubs with allocated quantities and protected `donorFloor`, composed actions (`Selected Action` vs `Alternative` vs `Rejected Alternative`), destination requirements, verified vs explicit unmet shortfalls, and failed-gate explanations (`Compare alternatives` toggle).
3. **Newly Added Installable PWA Support (`apps/web/public/manifest.webmanifest`, `sw.js`, `BFF_HOST=0.0.0.0`):**
   - Allows instant standalone installation on Android/iOS browsers (`http://localhost:4601` via `adb reverse` or LAN IP) with full WebGL MapLibre 3D Driver navigation alongside `apps/native` (Expo).
4. **Honest Scope & Boundaries:**
   - **Verified runtime:** Compound workflow executed in Simulation (`Reserve → Authorize → Dispatch → Demand surge`, `plans=22`, `incidents=8`, `outbox=486`, Mongo `history_simulation=486`), `npm run check` (`68/68` Vitest + `tsc` + `eslint`), and `npm run build:web`.
   - **Theoretical / future:** Criteria 9–10 peak-scaling & legacy ERP/WMS adapter diagrams in `submission/Aethron-Network.pptx`.
   - **Explicit boundaries:** External ERP/carrier dispatch returns `409` in Live Operations; iOS bundle exports cleanly on Linux but native iOS runtime execution is unverified without macOS/Xcode hardware.
