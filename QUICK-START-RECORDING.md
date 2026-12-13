# Quick Start — Video Recording

**Repository:** https://github.com/ziuus/aethron-network  
**Status:** ✅ ALL TECHNICAL WORK COMPLETE — RECORD VIDEO NOW

---

## 30-Second Setup

```bash
npm ci
npm run infra:up           # Docker Compose (wait 30s for warmup)
bash scripts/environments.sh
```

**Open in browser:**
- Live: http://127.0.0.1:4611
- Simulation: http://127.0.0.1:4601
- GitHub: https://github.com/ziuus/aethron-network/actions

**Get password** (keep off-screen):
```bash
cat .sentinel/live-password
```

---

## Recording Structure (13-19 minutes)

### 1. Presentation (5-7 min)
- All 18 slides from `submission/Aethron-Network.pptx`
- Pronounce: "AY-thron Network" 
- Key message: "120 usable doses, not just truck location"

### 2. Live Demo (4-5 min)
- Sign in as supervisor@localhost
- Create: 2 sites, 1 product, 1 vehicle, 1 demand
- Create: 3 accounts (dispatcher, warehouse manager, driver)
- As warehouse: add stock (84 kg)
- As dispatcher: assign shipment (30 kg)
- Show: Isometric 3D login (`http://127.0.0.1:4601` / `4611`), `Quicksand` + `JetBrains Mono` UI
- As driver: start trip, show Driver 3D OSRM turn-by-turn navigation map
- As warehouse: verify receipt (30 kg served)

### 3. Simulation (3-4 min)
- Switch to Simulation, choose Supervisor
- Reset demo, advance clock (+15 min)
- Run: Shipment delay → Temperature rise
- Show: SH-1 held, affected demand, proposed recovery
- Execute: Reserve → Authorize
- Result: 48/120 served, 72 short

### 4. Technical Proof (4-5 min)
- Event trace: PostgreSQL → Redpanda → MongoDB → WebSocket
- Database: `SELECT * FROM outbox ORDER BY id DESC LIMIT 7`
- Redis: Show x-cache header (MISS → HIT → MISS)
- Prometheus: Show metrics and alert
- GitHub Actions: Show CI passing (run #8)
- Android: Show Expo Go driver workspace (if time permits)

### 5. Close (1-2 min)
- Tests: 68/68 passing
- Repository: github.com/ziuus/aethron-network
- Limitations: Physical integrations unavailable, iOS runtime unverified
- Thank evaluators

---

## Emergency Procedures

**Services not ready?**
```bash
docker compose ps                    # Check all Up
curl http://127.0.0.1:4601/ready    # Check health
```

**Connector starting?**
```bash
curl localhost:38083/connectors/sentinel_simulation/status
# Wait for "state": "RUNNING"
```

**Something broke?**
- Use recorded walkthrough as backup: `submission/evidence/environments/environments-walkthrough.webm`
- Show static screenshots from `submission/evidence/current/`
- Always have database queries ready

**Restart if needed:**
```bash
# Ctrl+C to stop app
# Keep infrastructure: docker compose ps
# Restart: bash scripts/environments.sh
```

---

## Key Talking Points

**Opening:**
"Aethron Network protects cold-chain commitments through continuous detection and composable eight-skill recovery. Physical arrival earns zero credit until quality verification passes."

**Differentiators:**
- Deterministic engine (no LLM/agent framework required)
- Eight composable recovery skills
- Live/Simulation parity (identical workflows)
- Four operational roles with server-enforced RBAC

**Technical Proof:**
"This 12°C reading generated seven traced events: telemetry ingested → plan proposed → reserved → authorized → dispatched → requirement updated → verified. Each stage persisted to PostgreSQL, streamed through Debezium and Redpanda, archived in MongoDB, and pushed via WebSocket."

**Closing:**
"68 passing tests, clean-clone verified, published at github.com/ziuus/aethron-network. All 10 hackathon criteria met with disclosed limitations."

---

## What NOT to Show On Camera

- Login credentials (turn off terminal when showing password)
- WebSocket URLs in Network tab (contain session tokens)
- Any content from `.sentinel/` directory
- Personal browser history or bookmarks

---

## Post-Recording Checklist

- [ ] Review video for exposed credentials/tokens
- [ ] Verify audio quality throughout
- [ ] Confirm all 18 slides were presented
- [ ] Upload editable PowerPoint (not PDF)
- [ ] Upload video file
- [ ] Test repository access in signed-out browser
- [ ] Confirm deadline with organizer (handbook says Nov 13, year unclear)

---

## Full Documentation

For complete details, see:
- **Recording Guide:** `submission/COMPLETE-TECHNICAL-DEMONSTRATION.md` (12,500 words)
- **Status Report:** `SUBMISSION-READINESS.md` (comprehensive)
- **Session Summary:** `SESSION-27-COMPLETION.md` (what was done)

---

**You have everything you need. The technical work is complete. Record confidently.**

**Status:** ✅ READY TO RECORD

---

## Phone PWA & Network Reconfiguration Walkthrough

- **Install on Phone (PWA):** With `adb reverse tcp:4601 tcp:4601`, open `http://localhost:4601` in Chrome on Android and tap **Install app** (manifest + service worker served from `apps/web/public/`, BFF bound to `0.0.0.0`).
- **Highlight Primary Innovation (Recovery tab):** After injecting Cold Breach (and optional Demand Surge), open **Recovery** → **Adaptive network reconfiguration** → toggle **Compare alternatives** to show disrupted red dashed paths (`Held · 0 credit`) vs reallocated orange/teal donor paths, `donorFloor` protection, rejected gate reasons, and explicit unmet shortfalls.
