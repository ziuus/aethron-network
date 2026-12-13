# SupplyChain Sentinel — Presentation & Live Demonstration Script

> **Full Participant & Judging Guide:** See [submission/DEMONSTRATION-GUIDE.md](DEMONSTRATION-GUIDE.md) for the complete architecture walkthrough, 30-second pitch, Q&A, criteria mapping, and troubleshooting.

**Format required by Participant Handbook**: One continuous screen-and-voice recording starting with `submission/Sentinel.pptx` slide-by-slide, followed by the live application walkthrough.  
**Target duration**: 8–10 minutes (`~3 min` PPT walkthrough + `~6 min` live application demo).  
**Mode**: Paired Live + Simulation Compose stack (`bash scripts/environments.sh`) or single-mode sandbox (`npm run dev`).

---

## 0. Setup & Repeatable Reset (Before Recording)

```bash
# 1. Start infrastructure (PostgreSQL, Redpanda, Debezium Connect, MongoDB, Redis)
npm run infra:up

# 2. Start paired Live Operations (:4611) & Simulation (:4601)
bash scripts/environments.sh
```

Read the generated live supervisor password before recording:

```bash
cat .sentinel/live-password
```

**Repeatable Reset**: To restore Simulation to its clean baseline between takes without touching Live data:

- In UI: **Demo** → **Reset demo** → **Confirm reset** (or `POST http://127.0.0.1:4601/api/simulator/reset`).

---

## Part A: PowerPoint Narration (`submission/Sentinel.pptx`, Slides 1–17)

1. **Slide 1 (Title)**: "SupplyChain Sentinel is a requirement-centric cold-chain and supply-recovery platform built for Hackathon Brief #15. It protects clinical and grocery deliveries under delay, temperature breach, stock shortage, and vehicle loss."
2. **Slide 2 (Problem Statement)**: "Physical arrival does not guarantee usable supply. A truck can arrive on time with spoiled 10 °C vaccines. Sentinel tracks shipment delays, GPS, cold-chain excursions, supervisor escalations, and nearest-hub reorder drafts."
3. **Slide 3 (Challenges & Guarantees)**: "Ordinary trackers count arrival, risk stripping donor clinics, and allow concurrent double-booking. Sentinel enforces zero phantom credit, donor reserve floors, PostgreSQL exclusion locks, and four execution gates."
4. **Slide 4 (Closed-Loop Solution)**: "Our pure TypeScript engine runs deterministically with zero LLM dependencies, turning telemetry and ledger state into validated recovery actions."
5. **Slide 5 (Four Role Workspaces)**: "Four operational roles — Supervisor Command Center, Dispatcher Fleet Control, Warehouse Manager Inventory Operations, and Driver My Delivery — each with server-enforced access."
6. **Slide 6 (8 Recovery Skills & Objectives)**: "Eight typed skills — reallocate, reroute, reschedule, acquire, split/combine, protect/restrict, reconcile, investigate — ranked lexicographically from life-safety harm down to churn."
7. **Slide 7 (System Architecture)**: "Web microfrontends and Expo mobile share `packages/ui`, talking through a Fastify BFF to an authoritative Fastify API backed by PostgreSQL, Debezium, Redpanda, MongoDB, and Redis."
8. **Slide 8 (Cross-Platform, MFE & BFF)**: "React Native shared screens power web, Android, and iOS exports. `control-room` and `assurance` build as independent Vite remotes behind the REST/WebSocket BFF."
9. **Slide 9 (Polyglot Persistence & Caching)**: "PostgreSQL holds the ACID ledger and outbox; MongoDB archives CDC events idempotently; Redis caches environment-scoped snapshots (`MISS → HIT → CDC bust`)."
10. **Slide 10 (CDC Event Streaming)**: "Committed database changes flow through the outbox → Debezium WAL capture → Redpanda → BFF Kafka consumer → MongoDB + Redis invalidation + WebSocket push."
11. **Slide 11 (Security & Alerting)**: "67/67 automated tests pass, Gitleaks finds zero secrets, 0 high npm advisories, 2.72 ms cycle p95, and Prometheus alert rules transition `inactive → pending → firing → inactive`."
12. **Slide 12 (Live vs Simulation Isolation)**: "Live Operations uses real UTC time, empty initial state, and authenticated inputs with physical adapters cleanly blocked at 409; Simulation isolates all sandbox state in dedicated DB, cache keys, topic, and Mongo collection."
13. **Slides 13–14 (Theoretical Deployment & Multi-Region HA — PPT Only)**: "Stateless BFF/API pods scale via HPA; inventory pools stay pinned to a single primary writer per region with fenced failover to prevent split-brain double allocation."
14. **Slide 15 (Theoretical Legacy Java/EDI Integration — PPT Only)**: "An on-premise DMZ Spring Boot adapter bridges SOAP and EDI 856/861/940 over outbound-only mTLS into Kafka without exposing internal Java ports."
15. **Slides 16–17 (Verified Results & Boundaries)**: "Recovered 48/120 vaccine doses on time with 72 explicitly short, 500/400 compound comparison, and honest boundaries for carrier dispatch, IoT sensors, OSRM routing, and iOS device runtime."

---

## Part B: Live Application Walkthrough (~6 minutes)

### Act 1 — Live Operations & Mode Switch (60 s)
1. Open **http://127.0.0.1:4611**. Show that demo role shortcuts are disabled in Live Operations.
2. Sign in as `supervisor@localhost` with `.sentinel/live-password`.
3. Point out the empty operational state (`No operational records yet`), `Telemetry API enabled`, `Physical dispatch (unavailable)`, and the optional `Import operational manifest` form.
4. Click **Live Operations** pill in the header → **Open simulation** (switches cleanly to **http://127.0.0.1:4601**).

### Act 2 — Four Operational Roles (90 s)
1. Sign in as **Driver** (`Open demo`) → show interactive **Kerala Corridor Map** (`SH-1` & `SH-2`), switch to `SH-2` (**Start trip** → **Mark arrived at dock**), switch back to `SH-1` (**Report an issue** → **Delay** → **Send report**). Sign out.
2. Sign in as **Warehouse Manager** (`Open demo`) → show **Inventory Operations**, stock lines per site, **Open movements**, and **Reorder drafts** (nearest eligible hub). Sign out.
3. Sign in as **Dispatcher** (`Open demo`) → show map-first **Fleet Control**, vector/schematic map, routes, temperature overlay, and vehicle details. Sign out.
4. Sign in as **Supervisor** (`Open demo`) → show **Command Center** bento dashboard and **Notifications** drawer containing the driver's Delay report.

### Act 3 — Disruption Injection & Recovery Gates (120 s)
1. Open **Demo** (`Scenario lab`). Click **+15 min** to show simulated clock control, then click **Shipment delay** and **Temperature rise**.
2. Open **Shipments** → show `SH-1` at `10 °C`, **Quality hold**, and temperature trace.
3. Open **Alerts** → show critical `Cold Excursion` and `Delay` incidents, evidence trail, and supervisor acknowledgement.
4. Open **Recovery** → select the recommended `48 doses` transfer plan. Expand **Decision details** (objective vector + donor floor), then click **Reserve** → **Authorize** → **Dispatch** → **Execute**.

### Act 4 — Verified Receipts, Compound Recovery & CDC/Observability (90 s)
1. Open **Overview** / **Demand** → confirm **48 / 120 doses** verified on time and **72 short** (compromised cargo earned zero credit). Click **Run recovery** to replan residual demand.
2. Open **Demo** → inject **Fleet outage** or run **Compound recovery** (`Original plan`: 100/400, `With backup`: 500/0, `Without reserve`: 400/100).
3. Open **Assurance** → inspect **Service path** (`API → postgres → Debezium → Redpanda → BFF`, `redis`, `MongoDB`, `WebSocket`, `Telemetry`, `Dispatch`, `Receipts`) and recent CDC events.
4. In a terminal (optional quick proof): run `node scripts/rehearse-e2e.mjs` or `PATH="/tmp/sentinel-prom/usr/bin:$PATH" bash scripts/alert-proof.sh`, then reset Simulation and refresh **http://127.0.0.1:4611** to prove Live Operations remained untouched (`0` records).

---

## Service Failure Recovery During Recording

- **Port conflict or stale session**: Stop stack (`Ctrl+C`), ensure Docker containers are healthy (`docker compose ps`), restart `bash scripts/environments.sh`.
- **Simulation state already mutated**: Go to **Demo → Reset demo → Confirm reset**.
- **Verify all services ready**: `curl -s http://127.0.0.1:4601/ready && curl -s http://127.0.0.1:4611/ready`.
