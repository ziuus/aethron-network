# SupplyChain Sentinel — Complete Presentation & Demonstration Guide

> **Authoritative Participant Guide** for Hackathon Brief #15 (*Shipment Delay, Cold-Storage Temperature, and Restock Alert*).  
> This guide covers the product model, all four roles, Live vs. Simulation parity, slide narration ([Sentinel.pptx](Sentinel.pptx)), click-by-click live walkthrough, architecture, judge Q&A, honest gaps, and reset instructions.

---

## 1. Simple Problem & Product Explanation

**The Problem:** Conventional logistics trackers celebrate when a truck's wheels stop at a hospital dock. If vaccines cooked at `10 °C` in transit, a blind "Delivered" badge creates false confidence while clinics still run dry. Meanwhile, panicking dispatchers strip regional donor clinics below emergency reserves or double-book the same cold truck twice.

**What Sentinel Does:** SupplyChain Sentinel shifts logistics from shipment-centric ("where is truck 1?") to **requirement-centric closed-loop recovery** ("how many usable doses will reach Kozhikode Clinic within its deadline, and what safe fallback recovers the gap?"). Physical arrival earns **zero credit** until cold-chain integrity and dock receipt inspection pass. When delays, temperature excursions, stock shortages, demand surges, or vehicle breakdowns strike, Sentinel's deterministic recovery engine evaluates all feasible alternatives across hubs, protects donor reserve floors, enforces 4-gate execution (`Validate → Reserve → Authorize → Dispatch/Execute`), verifies dock receipts, and replans dynamically if a backup fails.

---

## 2. 30-Second Elevator Pitch

> *"SupplyChain Sentinel is a requirement-centric cold-chain recovery platform built on a unified cross-platform UI, isolated Vite microfrontends, Fastify BFF, Redis cache, PostgreSQL + MongoDB persistence, and Debezium/Redpanda CDC. Unlike blind GPS trackers, Sentinel never counts compromised cargo as fulfilled demand. When a temperature excursion or delay occurs, an 8-skill deterministic recovery engine computes validated, donor-safe recovery plans in ~3 milliseconds, enforces role-gated approvals and PostgreSQL exclusion locks, and continuously replans through verified dock receipt—with identical workflows across Live Operations and an isolated Simulation sandbox."*

---

## 3. Operational Roles Explained

Sentinel consolidates access into **4 core operational roles** enforced identically by both the BFF JWT layer and PostgreSQL API transactions (with `operator`, `quality`, `demand_owner`, `admin` preserved only inside policy/API contracts):

| Role | Workspace | Responsibilities & Server-Enforced Scope |
|---|---|---|
| **Supervisor** | **Command Center** (`Overview`) | Network-wide visibility of at-risk requirements, critical incidents, delivery commitments, inventory availability, recommended recovery approvals (`Reserve`, `Authorize`), `Simulation` controls, `Assurance` topology/metrics, critical alert acknowledgements, and switching between Live/Simulation (`POST /api/environment/switch`). |
| **Dispatcher** | **Fleet Control** (`Explore`) | Map-first multi-vehicle workspace (MapLibre/OpenFreeMap + schematic fallback), vehicle health filters (`All`, `Healthy`, `Delayed`, `Hold`), route/temperature inspection, telemetry playback scrubber, recovery coordination, and dispatch/execution actions (`plan:execute`). Blocked (`403`) from acknowledging `critical` alerts or running simulator chaos. |
| **Warehouse Manager** | **Inventory Operations** (`Inventory`) | Hub-grouped stock lines (`free`, `reserved`, `encumbered`, `blocked` — never mixing doses/vials/kg), low-stock alerts, nearest-hub replenishment drafts, transfer preparation (`plan:authorize`, `draft:commit`), and **Dock Receipt Verification** (`POST /api/shipments/:id/receive`, blocked if `qualityHold` is set). |
| **Driver** | **My Delivery** (`DriverView` / `DeliveryScreen`) | Strictly scoped (`delivery:own` — zero network analytics or WebSocket fleet feed). Interactive corridor map showing origin, vehicle position, completed trail, remaining leg, ETA, temperature limits, `Quality Hold — Do Not Hand Over` warnings, `Start trip` / `Mark arrived at dock` transitions (`POST /api/delivery/status`, `409` blocked on hold), and escalation (`Delay`, `Temperature concern`, `Vehicle breakdown`, `Delivery blocked`). |

---

## 4. Live Operations vs. Simulation Environments

Sentinel runs the **exact same codebase, UI workspaces, RBAC rules, recovery engine, validator, persistence, cache, and CDC pipeline** in both environments. Nothing is duplicated; only external boundaries differ:

| Boundary | Live Operations (`:4611` BFF / `:4610` API) | Simulation (`:4601` BFF / `:4600` API) |
|---|---|---|
| **Authentication** | Real credentials required (`BFF_USERS`, fail-closed in production, `DEMO_USERS` disabled, `/api/auth/demo` absent `404`). | Entry screen offers **1-click sandbox access** (`POST /api/auth/demo`, no password needed) + in-app role switcher (`Profile` drawer / Driver header). |
| **Initial State & Data** | Starts completely empty (`0` operational records); supports JSON template download, validated manifest import (`/api/manifest`), and incremental intake (`/api/records`). | Seeded on reset with **Kerala regional cold-chain corridor** (9 locations, 5 products, 8 vehicles, 10 shipments, 16 requirements). |
| **Clock & Telemetry** | Real UTC system clock; `/api/v1/telemetry` rejects `sim-*`, `scenario-driver`, and future timestamps. | Simulated clock (`start`, `pause`, `resume`, `advance`, `1×`/`2×`/`5×` speed) moving active GPS coordinates + temperature sensors into `/api/v1/telemetry`. |
| **External Adapters** | Physical carrier dispatch & external PoD receipt execution explicitly return HTTP `409` (`unavailable`) until real adapters are wired; internal dock receipt verification works for arrived shipments. | Simulated dispatch intents & completion adapters execute through the identical validation/reservation/receipt ledger (`POST /api/plans/:id/dispatch` & `execute`). |
| **Storage Isolation** | PostgreSQL `sentinel_live`, Redis `bff:live:*`, Kafka `sentinel_live.public.outbox`, Mongo `history_live`, mode-scoped JWT secret. | PostgreSQL `sentinel_simulation`, Redis `bff:simulation:*`, Kafka `sentinel_simulation.public.outbox`, Mongo `history_simulation`, mode-scoped JWT secret. Resetting Simulation never touches Live. |

---

## 5. Slide-by-Slide Presentation Narration (`submission/Sentinel.pptx`, Slides 1–17)

1. **Slide 1 (Title):** "SupplyChain Sentinel is Brief #15's requirement-centric cold-chain and supply-recovery platform — unifying Live Operations and an isolated Simulation sandbox behind a single codebase."
2. **Slide 2 (Problem Statement):** "We protect perishable healthcare and grocery deliveries against shipment delays, GPS loss, cold-chain excursions, stock shortages, and supervisor escalation gaps."
3. **Slide 3 (Why Existing Tools Fail):** "Traditional tracking celebrates wheel-stop arrival even on spoiled loads, risks stripping donor clinics during panic reallocation, and allows concurrent double-booking."
4. **Slide 4 (Proposed Solution):** "Sentinel closes the loop: `Telemetry -> Detection -> Feasibility Projection -> 8-Skill Recovery -> 4-Gate Execution -> Dock Verification -> Adaptive Replan`, using actual Kerala logistics coordinates."
5. **Slide 5 (Four Role Workspaces):** "Each role gets a purpose-built workspace enforced on both the BFF and API: Supervisor Command Center, Dispatcher Fleet Map, Warehouse Manager Inventory & Dock Receipts, and Driver Corridor Map."
6. **Slide 6 (8-Skill Recovery Engine):** "Our pure TypeScript engine combines 8 typed skills (*reallocate, reroute, reschedule, acquire, split/combine, protect/restrict, reconcile, investigate*) ranked lexicographically T1–T8."
7. **Slide 7 (Implemented Architecture):** "React Native Web & Expo share `@sc/ui`; Vite splits `control-room` and `assurance` microfrontends behind a Fastify BFF, API, Postgres, Redis, Redpanda, Debezium, MongoDB, and Prometheus."
8. **Slide 8 (Criteria 1–3 — Cross-Platform, MFE, BFF):** "Shared components export cleanly to web, Android, and iOS; authenticated REST/WebSocket flows run exclusively through the BFF."
9. **Slide 9 (Criteria 4–5 — Caching & Persistence):** "Redis caches per-mode dashboards and auto-invalidates on Debezium CDC events; Postgres holds ACID inventory with `btree_gist` exclusion locks while Mongo archives domain events."
10. **Slide 10 (Criterion 6 — Event Streaming & CDC):** "Transactions write atomically to Postgres `outbox`; Debezium streams changes into Redpanda so the BFF updates Mongo, busts Redis, and pushes live WebSocket events."
11. **Slide 11 (Criteria 7–8 — Security & Alerting):** "67/67 automated tests pass (`tsc` + ESLint + Vitest), Gitleaks finds zero secrets, zero critical/high npm findings remain, and Prometheus fires real `inactive -> pending -> firing -> inactive` alerts."
12. **Slide 12 (Live Operations & Simulation Modes):** "Live Operations starts empty with template download, previewed manifest intake, and strict telemetry provenance; Simulation provides a 9-hub Kerala digital twin with speed & fault injection."
13. **Slide 13 (Criterion 9 Theoretical — Edge & Auto-Scaling):** "Production edge topology uses CDN for versioned MFE chunks, HPA on stateless BFF/API pods, and sentinel-backed Redis cluster."
14. **Slide 14 (Criterion 9 Theoretical — HA & Failover):** "Single-writer Postgres HA enforces fenced epochs across multi-AZ replicas with read replicas and PITR WAL archiving."
15. **Slide 15 (Criterion 10 Theoretical — Legacy Integration):** "On-premise Java Spring/WMS systems bridge safely via a DMZ mTLS integration adapter translating SOAP and X12 EDI 856/861/940 into idempotent events."
16. **Slide 16 (Verified End-to-End Results):** "Full 25-step Compose rehearsal confirms `48/120` on-time vaccine recovery (`72` short, `0` credit for held cargo), Driver->Warehouse `80/80` dock verification, and `0` Live contamination."
17. **Slide 17 (Conclusion & Boundaries):** "Core recovery, multi-role workflows, CDC, and alerting are verified live; physical carrier/IoT/OSRM integrations and macOS iOS execution are explicitly disclosed boundaries."

---

## 6. Click-by-Click Live Demonstration Walkthrough (~6 Minutes)

### Step A — Unified Entry & Live Operations (~60s)
1. Open **`http://127.0.0.1:4611`** (Live Operations).  
   - *Expected outcome:* Shows `Live Operations · Sign in`, credential fields only (no fake passwords/demo cards), and the **`Try Simulation →`** button.
2. Sign in with `supervisor@localhost` and password from `cat .sentinel/live-password`.  
   - *Expected outcome:* Empty operational state (`No operational records yet`), transparent adapter status (`Telemetry API enabled`, `Physical dispatch (unavailable)`, `Receipt (unavailable)`), **`Download JSON template`**, **`Import operational manifest`** with live preview, and **`+ Add single record`**.
3. Click **`Live Operations → Open simulation`** in the header (or click `Try Simulation →` before login).  
   - *Expected outcome:* Redirects to **`http://127.0.0.1:4601`** and clears Live session cleanly.

### Step B — One-Click Role Parity: Driver → Warehouse → Dispatcher → Supervisor (~150s)
4. On Simulation entry, select **Driver** and click **`Open demo`**.  
   - *Expected outcome:* Enters `DriverView` directly via `POST /api/auth/demo` (no password). Interactive Kerala Map displays **Ernakulam → Kozhikode (`SH-1`)** and **Ernakulam → Kottayam (`SH-2`)** tabs.
5. Select **`SH-2 · Kottayam Medical College`** → click **`Start trip`** → click **`Mark arrived at dock`** (`Dock check complete`).  
   - *Expected outcome:* Status updates `Planned → In transit → Arrived`, timestamps lock, and `R-ORS-K` (`80 boxes`) still shows **`0` served** until dock inspection.
6. Switch cleanly to **Warehouse Manager** via top-right **`Switch simulation role` dropdown → `Warehouse`**.  
   - *Expected outcome:* Opens **Inventory Operations** (`11 stock lines across 4 hubs`, `Low-stock alerts`, `Transfers`, `Reorder drafts`).
7. Click **`Transfers`** tab → click **`Verify receipt (80)`** on `SH-2` → open **`Demand`** → toggle **`All`** and click `R-ORS-K`.  
   - *Expected outcome:* Toast confirms verification; `R-ORS-K` transitions to **`100%` (`80 / 80 boxes`)**; **Replay** (`POST /api/shipments/SH-2/receive`) is blocked (`409`).
8. Switch via top-right **`Profile` (`WM`) → `Dispatcher`**.  
   - *Expected outcome:* Opens **Fleet Control** map across Kerala with `All vehicles / Healthy / Delayed / Hold` filters, `Recenter`, `Temperature`, `Routes`, and 10 shipment cards.
9. Switch via **`Profile` (`DI`) → `Supervisor`**.  
   - *Expected outcome:* Opens **Command Center** bento dashboard (`At risk`, `In transit`, `Cold chain`, `Deliveries` ranked by urgency, `Recent alerts`).

### Step C — Continuous Intelligence, Disruption & Recovery Gates (~120s)
10. Open **`Demo`** (`Scenario lab`) → switch speed to **`2×`** → click **`+30 min`**.  
    - *Expected outcome:* Simulation clock advances `16:00 → 16:30 UTC`; `EmitSimulationMovement` updates GPS coordinates along active Kerala corridors and publishes CDC events.
11. Click **`Shipment delay`** and **`Temperature rise`**.  
    - *Expected outcome:* `SH-1` breaches `10.0 °C`, goes on **`qualityHold`**, triggers critical `Cold Excursion` & `Delay` alerts, and automatically proposes recovery plans. (Switch briefly to Driver role if desired to show **`Quality Hold — Do Not Hand Over Cargo`** and disabled handover button!)
12. Open **`Alerts`** → acknowledge critical incident (as Supervisor — Dispatcher receives `403`).
13. Open **`Recovery`** → select **`Reallocate · 48 dose` (`R-VAX`)** → expand **`Decision details`** → click **`Reserve` → `Authorize` → `Dispatch` → `Execute`**.  
    - *Expected outcome:* All 4 gates succeed (`200`); `Overview` & `Demand` now credit **`48 / 120 doses` Verified on time (`72 short`)**; spoiled `SH-1` cargo earns `0`.
14. Open **`Demo`** → run **`Demand surge`**, **`Vehicle breakdown`**, **`Partial / infeasible demand`**, and **`Compound recovery`**.  
    - *Expected outcome:* Compare `Original (100/400)`, `With backup (500/0)`, `Without reserve (400/100)` side-by-side without contaminating the main ledger.
15. Open **`Assurance`** → click **`Topology`** and telemetry/CDC views, then return to **`http://127.0.0.1:4611`** (Live) to prove `0` records leaked across environments.

---

## 7. Compound Disruption Story & Decision Engine Design

### Connected Story
When `SH-1` (120 doses vaccine + 60 vials insulin, Ernakulam → Kozhikode) sustains a cooling failure (`10 °C`), its cargo enters **`qualityHold`**. Even though the truck finishes moving physically, physical delivery credit equals **zero**. Hub `HUB-C` holds 60 doses in `B-VAX-C`, of which `20%` (`12 doses`) must stay protected for local safety floors—leaving **48 transferable doses** on `VEH-4` arriving within Kozhikode's `[16:00, 21:00Z]` window (`189 km`). Sentinel executes that `48`-dose transfer (`R-VAX = 48/120`, explicit `72` residual + draft PO), then when secondary truck failure or regional demand surge strikes (`compound` / `surge`), it re-runs feasibility across backup hubs (`HUB-N`, `HUB-S`, `DEPOT-Q`) and either recovers `500/500` or reports exact infeasible gaps (`400/500`).

### Why Deterministic Intelligence (No LLM on the Decision Path)?
Supply-chain recovery touches clinical life safety and financial commitments. Sentinel keeps an **explicit closed-loop deterministic feedback cycle** (`Detect → Project → Compose 8 Skills → Rank Lexicographically T1–T8 → Validate Independently → Reserve w/ Exclusion Lock → Authorize → Dispatch/Verify → Reconcile → Replan`) rather than LLM guessing:
- **Zero hallucinations:** Quantities conserve mass strictly (`onHand - encumbered - reserved - unavailable >= 0`).
- **Auditable tie-breaks & reproducibility:** Identical history produces identical byte-for-byte hash digests (`replay determinism` verified in tests).
- **Sub-5 ms cycle latency:** Runs inside transactional SLA windows without external API cost or latency spikes.

---

## 8. Official Evaluation Criteria Mapping

| Criterion | How Sentinel Satisfies It & Evidence |
|---|---|
| **1. Unified Cross-Platform FE** | Shared `@sc/ui` (`AppShell`, `LoginScreen`, `DeliveryScreen`, shared screens/tokens) powers `apps/web` (`react-native-web`) and `apps/native` (Expo web `507KB`, Android `1.6MB`, iOS `1.6MB` exports passing; earlier Android emulator captures preserved). |
| **2. Microfrontend & BFF Architecture** | Vite shell (`apps/web/src/main.ts`) dynamically loads independently built `control-room` and `assurance` MFEs; all frontend requests route through Fastify BFF (`apps/bff`). |
| **3. BFF API Protocol** | Validated JSON REST routes (`/api/auth/login`, `/api/auth/demo`, `/api/dashboard`, `/api/delivery*`, `/api/shipments/:id/receive`, `/api/plans/:id/*`, `/api/manifest`, `/api/records`, `/api/telemetry`) + WebSocket `/ws`. |
| **4. Caching Mechanism** | Scoped Redis cache `bff:${mode}:dashboard:${role}:${version}` verified via live `MISS -> HIT -> CDC MISS` transitions and tested resilient fallback (`tests/workflow.test.ts`). |
| **5. SQL & NoSQL Persistence** | Dual PostgreSQL databases (`sentinel_live`, `sentinel_simulation`) with `btree_gist` non-overlapping vehicle claim locks + MongoDB (`history_live`, `history_simulation`). |
| **6. Distributed Event Streaming & CDC** | Postgres `outbox` table → Debezium Connect → Redpanda `sentinel_${mode}.public.outbox` → BFF Kafka consumer → Mongo archival + Redis bust + WebSocket broadcast (`simulation.changed`, `plan.proposed`, `plan.dispatched`, `requirement.updated`, `plan.verified`). |
| **7. Code Review & Security Scans** | `tsc --noEmit`, ESLint, `vitest run` (`67/67` across 9 files), GitHub Actions `.github/workflows/check.yml`, `npm audit` (0 critical/high; 3 moderate in dev/CLI `expo -> @expo/fingerprint`), Gitleaks (0 leaks), `timingSafeEqual`, rate limits, strict Zod & RBAC checks. |
| **8. Observability & Alerting** | Structured Pino logs with redacted auth headers, `/health`, `/ready`, `/metrics`, `infra/prometheus-rules.yml`, and live `alert-proof.sh` proving `inactive -> pending -> firing -> inactive`. |
| **9. Deployment & Scaling (PPT)** | Covered in `Sentinel.pptx` Slides 13–14 and [docs/operations.md](../docs/operations.md) (CDN MFE cache, stateless HPA, single-writer Postgres epochs, backup/restore). |
| **10. Legacy Integration (PPT)** | Covered in `Sentinel.pptx` Slide 15 (DMZ Java Spring Boot adapter translating SOAP/X12 EDI 856/861/940 over mTLS to Kafka). |

---

## 9. Likely Judge Q&A

- **Q: Is Simulation just mocked frontend cards?**  
  **A:** No. Clicking any scenario in Simulation calls the real BFF → API → Postgres `sentinel_simulation` → pure `@sc/domain` engine → Debezium/Redpanda CDC → Redis → WebSocket. Even GPS movement on `Advance` writes real rows through `store.ingestTelemetry`.
- **Q: How do you prevent Simulation from affecting Live Operations?**  
  **A:** Separate Postgres DBs (`sentinel_live` vs `sentinel_simulation` with startup `operating_environment` guard), mode-prefixed JWT secrets (`live:...` vs `simulation:...`), separate Redis keys (`bff:live:*` vs `bff:simulation:*`), separate Kafka topics and Mongo collections (`history_live` vs `history_simulation`). Cross-mode tokens return `401`; header mismatches return `409`.
- **Q: What stops a Driver from marking spoiled vaccines delivered?**  
  **A:** First, a temperature breach automatically places `qualityHold = true` (`409` on `POST /api/delivery/status` `mark_arrived` & `POST /api/shipments/:id/receive`). Second, even on healthy cargo, `mark_arrived` only logs physical dock arrival (`verifiedQty` stays `0` until Warehouse Manager or Supervisor completes dock receipt verification).
- **Q: Why isn't an external LLM picking recovery trucks?**  
  **A:** Allocation and clinical cold-chain compliance require conservation of mass, deadline arithmetic, and repeatable audit trails. Determinism guarantees zero double-allocation, exact replay, and ~3 ms cycles.

---

## 10. Honest Boundaries & Limitations

- **External Adapters (By Scope):** No physical GPS hardware, IoT loggers, commercial fleet dispatch APIs, external PoD webhooks, or commercial OSRM server are connected unless credentials/endpoints are supplied; Live mode returns HTTP `409` for external carrier execution.
- **Cross-Platform Runtime:** Web builds and Expo exports (`web`, `android`, `ios`) pass after final edits; current-pass native Android emulator runtime was skipped (host lacks an AVD image; earlier emulator PNGs are preserved), and native iOS runtime is unverified on Linux (requires macOS/Xcode).
- **Security Audit Caveat:** `npm audit` shows 3 moderate `minimatch` advisories solely under CLI/dev dependency `expo -> @expo/fingerprint` (0 critical/high; deliberately kept without `npm audit fix --force` to avoid breaking Expo SDK 58).
- **Production Operations:** Production deployment still requires an external OAuth/OIDC provider, automated SQL migrations (Flyway/Prisma/Atlas), Alertmanager webhooks, and managed HA infrastructure.

---

## 11. Troubleshooting & Repeatable Reset

```bash
# Start full Docker infrastructure (Postgres, Redis, Redpanda, Connect, Mongo)
npm run infra:up

# Start paired Live (:4611) + Simulation (:4601)
bash scripts/environments.sh

# Inspect readiness & live supervisor password
curl -s http://127.0.0.1:4601/ready
curl -s http://127.0.0.1:4611/ready
cat .sentinel/live-password

# Repeatably reset Simulation to healthy Kerala 9-hub baseline (touches ONLY simulation)
TOKEN=$(curl -fsS -X POST http://127.0.0.1:4601/api/auth/demo -H 'content-type: application/json' -d '{"role":"supervisor"}' | node -e "console.log(JSON.parse(require('fs').readFileSync(0,'utf8')).token)")
curl -fsS -X POST http://127.0.0.1:4601/api/simulator/normal -H "authorization: Bearer $TOKEN"

# Run automated proofs
npm run check
node scripts/rehearse-e2e.mjs
PATH="/tmp/sentinel-prom/usr/bin:$PATH" bash scripts/alert-proof.sh
```

---

## 12. Final Recording & Submission Checklist

- [ ] Confirm GitHub repository visibility (`public` / `private`) and push branch `feat/premium-ui`.
- [ ] Reset Simulation (`normal`), verify `http://127.0.0.1:4601/ready` and `http://127.0.0.1:4611/ready` both report `"ready":true`.
- [ ] Record **one continuous narrated screen capture**: `submission/Sentinel.pptx` (Slides 1–17) followed directly by Steps A–C above (~8–10 min).
- [ ] Upload `submission/Sentinel.pptx`, narrated video, acceptance report, and evidence link to the official hackathon submission portal before deadline.
