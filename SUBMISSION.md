# SupplyChain Sentinel — Submission summary

**Challenge**: Brief #15 — Supply-chain recovery platform  
**Repository**: <https://github.com/YOUR_USERNAME/Supplychain> _(replace with actual URL)_  
**Participant**: _(your name)_  
**Submission date**: November 13, 2026 by 5:00 PM _(verify actual deadline)_

---

## Executive summary

SupplyChain Sentinel is a **requirement-centric supply recovery platform** that protects cold-chain pharmaceutical deliveries under disruption. When a refrigerated truck reports a temperature breach, the system:

1. Immediately places a **quality hold** on compromised cargo
2. Projects **feasibility** across alternate sources, vehicles and routes
3. Composes **recovery plans** using eight typed skills (reallocate, reroute, reschedule, acquire, split/combine, protect, reconcile, investigate)
4. Enforces **transactional gates**: independent validation, reservation mutual exclusion, role-based authorization, version checks
5. Measures **verified service** — physical arrival without quality earns zero credit
6. Preserves **audit trails** with time-stamped evidence chains

**Key principle**: A truck can arrive on time and still leave a clinic without usable medicine. Sentinel tracks what matters: *requirement fulfilment* under constraints of time, quantity, quality, capacity, cost and policy.

---

## Technical highlights

### Architecture (10 requirements × 10 points)

| Requirement | Implementation | Evidence file |
|-------------|----------------|---------------|
| **Modular microservices** | Authoritative API, dedicated BFF, independent web remotes | `docs/architecture.md`, `docker-compose.yml` |
| **Polyglot persistence** | PostgreSQL (ledger), MongoDB (archive), Redis (cache) | `submission/evidence/compose.txt` |
| **Event streaming & CDC** | Debezium → Redpanda → WebSocket push | `submission/evidence/integration.txt` |
| **Code review & security** | Semgrep rules, npm audit, Gitleaks, GitHub workflow | `submission/evidence/scan.txt`, `.github/workflows/check.yml` |
| **Observability & alerting** | Prometheus metrics, monitoring script, health endpoints | `scripts/monitor.mjs`, `submission/evidence/monitor.jsonl` |
| **React Native mobile** | Shared screens, Android verified, iOS exported | `submission/evidence/android.png`, `submission/evidence/native.txt` |
| **AI/ML decision-making** | Deterministic feasibility engine, eight recovery skills, bounded scenarios | `packages/domain/`, `tests/domain.test.ts` (27 tests) |
| **Frontend excellence** | Responsive operations workspace, network map and verified recovery | [Recorded demo](submission/evidence/pass2/interactions.webm), [screenshots](submission/evidence/pass2/) |
| **Deployment strategy** | Theoretical design: multi-region active-active, HPA, circuit breakers | `docs/operations.md` §Deployment strategy |
| **Legacy integration** | Theoretical design: Java/EDI adapter, SOAP gateway, async transformation | `docs/operations.md` §Java/EDI legacy integration |

### Deterministic correctness

**No LLM required**. The decision engine is a **pure function** with proven properties:

- **Oracle tests** (spec §8): Hand-checkable numbers with explicit expected values
- **Quantity conservation**: No negative stock, no over-allocation, no phantom units
- **Objective hierarchy**: Lexicographic comparison (spec §6), late demand never preempts protected commitments
- **Independent validation**: Separate validator rejects invalid plans before dispatch (zero intents on violation)
- **Idempotent replay**: Same event sequence produces same hash, suppresses external sends
- **Reservation mutual exclusion**: PostgreSQL transactions serialize concurrent attempts (150-100=50 in race test)

**66 tests pass** across 9 suites covering feasibility projection, validator mutations, reservation conflicts, replay determinism, objective fixtures, role authorization, driver map/hold workflows, environment isolation, and safety constraints.

### Real-time integration

**Verified end-to-end** (not theoretical):

1. Temperature breach → PostgreSQL outbox
2. Debezium captures change → publishes to Redpanda
3. BFF Kafka consumer receives event → invalidates Redis cache
4. WebSocket pushes to connected clients → dashboard updates
5. MongoDB archives historical event → audit trail preserved

Evidence: `submission/evidence/integration.txt` shows dashboard HIT, `plan.proposed` event, MongoDB document, cache MISS, 48 verified doses.

### React Native composition

**Shared codebase** across web and native:

- `packages/ui`: Platform-agnostic React Native screens (LoginScreen, OverviewScreen, AlertsScreen, PlansScreen, etc.)
- `apps/web`: react-native-web + Vite remotes (control-room, assurance) dynamically loaded by shell
- `apps/native`: Expo app consuming same `packages/ui` screens at build time

**Verified**: Android bundle (1.6MB Hermes bytecode) tested on emulator, iOS bundle (1.6MB) exported successfully. Web remotes built as independent bundles.

---

## Repository structure

```
├── packages/
│   ├── contracts/        # Shared types, API schemas, event definitions
│   ├── domain/           # Pure decision engine (zero I/O dependencies)
│   └── ui/               # Shared React Native screens
├── apps/
│   ├── api/              # Authoritative Fastify service (PostgreSQL ledger)
│   ├── bff/              # Backend-for-Frontend (REST + WebSocket + CDC)
│   ├── web/              # Vite shell + microfrontend remotes
│   ├── native/           # Expo app (Android/iOS)
│   └── simulator/        # Deterministic scenario generator
├── infra/
│   ├── db/schema.sql     # PostgreSQL schema
│   ├── connector.json    # Debezium configuration
│   └── semgrep.yml       # Security scanning rules
├── tests/                # 57 unit/integration tests
├── scripts/              # Development automation
├── docs/
│   ├── decision-specification.md   # Formal spec (60KB, axioms A1-A5, §1-§10)
│   ├── architecture.md             # System design and boundaries
│   ├── operations.md               # Deployment, scaling, Java/EDI integration
│   ├── handoff.md                  # Audit, limitations, rubric self-assessment
│   └── implementation-progress.md  # Engineering log
├── submission/
│   ├── Sentinel.pptx              # PowerPoint presentation
│   ├── demo.md                    # 8-10 minute narrated walkthrough script
│   └── evidence/                  # Screenshots, logs, test outputs
├── docker-compose.yml             # PostgreSQL, Redpanda, Debezium, MongoDB, Redis
└── README.md                      # Setup and verification instructions
```

**3 commits**, 114 files changed, **7284 insertions**:
1. `feat(domain): deterministic decision core with oracle tests`
2. `feat(api): authoritative ledger, reservations and execution gates`
3. `feat(submission): complete documentation and submission materials`

---

## Running the demo

### Quick start (sandbox mode)

```bash
npm ci
npm run dev
```

Open <http://127.0.0.1:4401>, sign in as **Supervisor**, click **Open demo**. Follow `submission/demo.md` for narrated walkthrough.

### Full stack (with CDC)

```bash
cp .env.example .env
npm run infra:up
npm run seed
npm run dev
```

Verify CDC pipeline: `npm run verify:stack`

### Paired Live Operations + Simulation (with CDC)

```bash
npm run infra:up
bash scripts/environments.sh
cat .sentinel/live-password
```

- **Live Operations:** <http://127.0.0.1:4611> (`supervisor@localhost`)
- **Simulation Sandbox:** <http://127.0.0.1:4601> (demo roles enabled)

### Verification commands

```bash
npm run check                                           # 66 tests, typecheck, lint
npm run build:web                                       # Build shell + remotes
npm run scan                                            # Security audit + Gitleaks
npm run benchmark                                       # Cycle latency (1.87 ms median / 2.72 ms p95)
PATH="/tmp/sentinel-prom/usr/bin:$PATH" bash scripts/alert-proof.sh  # Prometheus alert proof
node scripts/rehearse-e2e.mjs                           # 25-step paired stack rehearsal
```

---

## Recorded recovery

[Watch the 31-second walkthrough](submission/evidence/pass2/interactions.webm). A simulated temperature excursion puts the original shipment on hold. The supervisor reviews alternatives, reserves resources, authorizes the transfer and dispatches it. The simulator confirms 48 of 120 vaccine doses on time. Replanning starts with 72 still short.

To reproduce from a clean checkout with dependencies installed, start an isolated simulator in one terminal. Use a fresh pair of ports and keep this server running.

```bash
API_PORT=4490 BFF_PORT=4491 STORE=memory API_SERVICE_KEY=$(openssl rand -hex 32) TELEMETRY_API_KEY=$(openssl rand -hex 32) bash scripts/dev.sh
```

In a second terminal, use the project's Playwright proof dependency and local Chromium. Set `CHROMIUM` if the executable is outside `/usr/bin/chromium`. The first command changes the simulator state. Run it once on a fresh baseline. The second checks the resulting receipt, chart interactions and separate hospital cases.

```bash
BFF_PORT=4491 node scripts/capture-ui.mjs --record --inject-cold --execute
BFF_PORT=4491 node scripts/visual-check.mjs
BFF_PORT=4491 node scripts/capture-ui.mjs
```

The recording uses in-memory services with CDC disabled. The earlier distributed integration evidence is separate. Hospital cases are independent simulations. The no-reserve case produces 400 verified doses and 100 outstanding against a different 500-dose requirement.

## Evidence artifacts

All in `submission/evidence/`:

| File | Description |
|------|-------------|
| `login.png` | Initial dashboard (clean minimal UI) |
| `demo.png` | Temperature breach alert |
| `demand.png` | 48 verified doses, 72 short (after recovery) |
| `android.png` | Mobile app screenshot |
| `integration.txt` | End-to-end CDC verification log |
| `pass2/checks.txt` | Earlier 57-test check output (superseded by current 66/66 suite in `checks.txt`) |
| `e2e-rehearsal.txt` | 25-step paired Live + Simulation rehearsal log |
| `environments/` | Live Operations, Simulation, mode-switch captures + `environments-walkthrough.webm` |
| `roles/` | Desktop & mobile captures for all 4 roles |
| `scan.txt` | Security scan results (0 high findings, 3 moderate Expo deps) |
| `compose.txt` | Docker stack startup log |
| `benchmark.json` | Performance metrics (1.87ms median, 2.72ms p95 cycle time) |
| `monitor.jsonl` | API metrics sample |

PowerPoint deck: `submission/Sentinel.pptx` (17 slides)  
Complete guide & narration: `submission/DEMONSTRATION-GUIDE.md`  
Final Acceptance Report: `submission/FINAL-ACCEPTANCE-REPORT.md`

---

## Limitations (explicitly documented)

### Simulation boundaries
- No actual vehicle dispatch (simulated receipts)
- No real GPS stream (synthetic coordinates)
- No supplier integration (draft purchase orders)
- No temperature sensors (scripted readings)
- Routing uses haversine × 1.25 (not real road network)
- Demo credentials (not OAuth/SAML)

### Technical gaps
- Physical fleet dispatch, receipt PoD, IoT sensor SDK, and commercial OSRM road proxy are unconfigured in Live mode (blocked explicitly at HTTP `409`)
- Enterprise OAuth/OIDC IdP and automated SQL migrations (Flyway/Liquibase) not yet added
- No multi-region deployment or live Java/EDI adapter (theoretical PPT architecture only)
- Native iOS runtime and post-redesign Android device runtime remain unverified (bundles exported cleanly; earlier Android emulator captures recorded)

**Authoritative acceptance assessment**: [submission/FINAL-ACCEPTANCE-REPORT.md](submission/FINAL-ACCEPTANCE-REPORT.md)

---

## Human-only release tasks

- [ ] **Record video**: Continuous 8–10 minute screen recording with voice narration (PPT slides first, then live demo) following `submission/demo.md`
- [ ] **Verify deadline**: Confirm official event cutoff before uploading or pushing
- [ ] **Publish repository**: Configure GitHub remote, push `feat/premium-ui` (or intended default branch), verify clean remote state
- [ ] **Share links**: Upload submission materials + video to the required cloud storage location and share link via event portal

---

## Contact and support

For questions about setup or verification:
- Read [README.md](/README.md) for comprehensive instructions
- Check [docs/operations.md](/docs/operations.md) for troubleshooting
- Review [submission/demo.md](/submission/demo.md) for walkthrough steps

**Simulation is explicit**. This is a demonstration with synthetic data, not a production deployment. The correctness properties proven in tests would transfer to real integrations by replacing simulation boundaries while preserving the validated decision logic.

---

**Repository ready for submission**. Record voice narration, publish repository, share links before deadline.
