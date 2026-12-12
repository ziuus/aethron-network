# SupplyChain Sentinel — Demo script

**Duration**: 8-10 minutes  
**Mode**: Sandbox (npm run dev) or full stack (with Docker Compose)  
**Narration**: Follow this script for consistent, evidence-backed demonstration

---

## Setup (before recording)

```bash
# Sandbox mode (fastest)
npm ci
npm run dev

# OR full stack mode (shows CDC)
test -f .env || cp .env.example .env
npm run infra:up
npm run seed
npm run dev
```

Wait for "API ready on :4400" and "BFF ready on :4401" messages.

Open browser: http://127.0.0.1:4401

---

## Act 1: Baseline state (90 seconds)

**Screen**: Login page

**Narrate**:
> "SupplyChain Sentinel protects requirement fulfilment under disruption. I'll sign in as a supervisor to see the network baseline."

**Action**: Select **Supervisor** role, click **Open demo**

**Screen**: Overview dashboard

**Narrate**:
> "The dashboard shows delivery deadlines and cold-chain status. All shipments are currently within temperature limits."

**Action**: Click **Inventory** tab

**Screen**: Inventory list

**Narrate**:
> "Inventory tracks stock levels, automatic reorder thresholds, and donor commitments that cannot be preempted."

**Action**: Click **Shipments** tab, scroll to SH-1

**Screen**: Shipment list showing SH-1 temperature 4.5°C

**Narrate**:
> "Shipment SH-1 is carrying 120 vaccine doses at 4.5 degrees Celsius, within the required 2-8 degree cold chain."

---

## Act 2: Temperature breach incident (90 seconds)

**Action**: Click **Demo** menu → **Temperature rise**

**Screen**: Shipment SH-1 now shows 9.2°C with red warning

**Narrate**:
> "A temperature sensor reports 9.2 degrees, exceeding the safe threshold. The system immediately places a quality hold on this cargo."

**Action**: Click **Alerts** tab

**Screen**: Alert queue showing "Cargo quality hold"

**Narrate**:
> "The supervisor alert queue now shows the incident. The affected requirement is at risk — 120 doses cannot be delivered from this shipment."

**Action**: Click **Recovery** tab

**Screen**: Recovery plan list

**Narrate**:
> "The recovery engine has generated alternative options. Let's inspect the top-ranked plan."

---

## Act 3: Recovery decision (120 seconds)

**Action**: Click on first plan in list (48-unit transfer)

**Screen**: Plan detail modal

**Narrate**:
> "This plan proposes transferring 48 doses from a nearby warehouse hub. The decision details show the feasibility projection: source availability, vehicle capacity, travel time, and service window."

**Action**: Scroll to show Expected service: 48 units, Cost breakdown

**Narrate**:
> "The objective function prioritizes deadline adherence over cost. This meets the immediate critical tranche of 48 doses, leaving 72 still short. Notice the independent validator status is pending — no dispatch happens without it."

**Action**: Click **Reserve**

**Screen**: Toast notification "Resources reserved"

**Narrate**:
> "Reservation is a transactional gate. The warehouse quantity and vehicle are now held exclusively for this plan. Concurrent attempts on the same resources would be rejected."

**Action**: Click **Authorize** (may need to scroll or reopen plan)

**Screen**: Toast notification about authorization decision

**Narrate**:
> "Authorization checks the supervisor's spend limit and required permissions. This passes. Next, the independent validator runs the same feasibility check to prevent execution of invalid plans."

**Action**: Click **Validate** (if button visible, otherwise continue)

**Screen**: Validation result

**Narrate**:
> "Independent validation passed. All gates are now green."

**Action**: Click **Dispatch**

**Screen**: Toast "1 simulated dispatch"

**Narrate**:
> "Dispatch generates execution intents. In a production system, these would trigger fleet management APIs. Here, they're simulated immediately for demonstration."

**Action**: Click **Execute**

**Screen**: Toast "1 simulated receipt"

**Narrate**:
> "Execution simulates the transfer completing. Let's verify the demand was credited."

---

## Act 4: Verification (60 seconds)

**Action**: Click **Demand** tab

**Screen**: Requirement detail showing 48 verified, 72 short

**Narrate**:
> "The requirement now shows 48 doses verified — usable service credit. 72 remain short. Importantly, the held shipment earned zero credit. Physical arrival without quality does not count as service."

**Action**: Click on the requirement, then **Show history** (if available)

**Screen**: History log showing receipt event

**Narrate**:
> "The audit trail preserves the receipt event with timestamp. This evidence chain is immutable — a later data correction would be recorded as new evidence, not by editing history."

**Action**: Return to **Recovery** tab

**Screen**: Plan list now shows executed plan as completed

**Narrate**:
> "The executed plan is marked complete. The system would continue monitoring for further disruptions and re-plan if needed."

---

## Act 5: Alternative scenario comparison (60 seconds)

**Action**: Click **Demo** menu → **Reset demo** → **Confirm**

**Screen**: Dashboard resets

**Narrate**:
> "Let me demonstrate scenario comparison. I'll reset the demo to baseline."

**Action**: Click **Demo** menu → **Stationary GPS**

**Screen**: Shipment list shows vehicle stopped

**Narrate**:
> "This scenario simulates a vehicle breakdown — GPS coordinates haven't changed for 60 seconds."

**Action**: Click **Alerts** tab

**Screen**: Alert showing "Telemetry stale" or similar

**Narrate**:
> "The system flags stale telemetry as a distinct incident class. Missing evidence is different from observed breach."

**Action**: Click **Demo** menu → **Show compound scenario**

**Screen** (if implemented): Separate hospital scenario results

**Narrate**:
> "The compound facility test runs two parallel scenarios: with and without emergency stock. One achieves 500 doses, the other reports a 100-dose shortage. Both preserve donor commitments — higher-tier objectives never sacrifice protected requirements for general demand."

---

## Act 6: Technical verification (optional, 60 seconds)

**If time allows and running full stack**:

**Action**: Open second terminal, run:
```bash
npm run monitor -- --once
```

**Screen**: Terminal output showing metrics

**Narrate**:
> "The monitoring script queries Prometheus metrics: request rate, cycle duration, reservation conflicts. The API exposes detailed telemetry for observability."

**Action**: Open http://127.0.0.1:38083/connectors/sentinel/status in browser

**Screen**: Debezium connector status

**Narrate**:
> "This shows the Debezium CDC connector status — it's consuming from the PostgreSQL outbox and publishing events to Kafka. The BFF receives these events and pushes to connected clients via WebSocket."

---

## Closing (30 seconds)

**Screen**: Back to Overview dashboard

**Narrate**:
> "SupplyChain Sentinel demonstrates requirement-centric recovery: quantity conservation, independent validation, objective hierarchy, and audit trails. The deterministic engine needs no LLM or paid API — correctness is proven in tests with hand-checkable oracle values. Simulation boundaries are explicit: no real vehicles, no actual suppliers, synthetic GPS. Production deployment would replace these boundaries with live integrations while preserving the correctness properties. Thank you."

**Action**: Stop recording

---

## Evidence checklist

After demo recording, verify these artifacts exist in `submission/evidence/`:

- [ ] `login.png` — Initial dashboard
- [ ] `demo.png` — Temperature breach alert
- [ ] `demand.png` — Verified doses after recovery
- [ ] `integration.txt` — CDC verification log (if full stack)
- [ ] `checks.txt` — `npm run check` output (52 tests passing)
- [ ] `scan.txt` — Security scan results
- [ ] `compose.txt` — Docker stack startup log (if full stack)
- [ ] `android.png` — Mobile app screenshot
- [ ] `benchmark.json` — Performance metrics

## Troubleshooting

**Services won't start**: Check ports 4400/4401 not in use, Node 22 installed, npm ci completed

**Temperature rise doesn't trigger alert**: Ensure fresh demo (no previous mutations), wait 2 seconds for detection cycle

**Reservation fails**: Likely concurrent access — reset demo and retry immediately

**CDC not working**: Check Docker containers running (`docker compose ps`), connector status at port 38083, Kafka topics created

**WebSocket not pushing**: Check browser console for connection, BFF health endpoint at :4401/health

**Video recording tips**: Use OBS Studio or similar, 1920×1080 minimum, include audio narration, show face in corner (optional but adds credibility), keep under 10 minutes total
