# Implementation progress

Updated 2026-12-13

## Recovery assessment (as found)

The repository had no commits. It contained the participant handbook, a 270-line decision
specification, a compatibility proof plan, and a `proofs/` directory (source fixtures,
installed node modules, local Android SDK/AVD, and `evidence/`). Codex stopped while
attempting the first compatibility gate: shared Fleet component in web/Android/iOS.

Status of existing work:

| Item | State | Evidence |
|---|---|---|
| Decision specification | Complete, authoritative | `docs/decision-specification.md` (A1–A5, §1–§10) |
| Proof plan | Complete plan | `docs/compatibility-proof-plan.md` |
| Gate 1 web composition | **Verified** | `proofs/evidence/web-v1v2.txt`: identical host SHA-256 `6b9fc808…`, feature v1/v2 different hashes, auth + nav preserved |
| Gate 1 Android runtime | **Verified** | Expo Go installed on `emulator-5580` (booted), app bundled (712 modules), screenshot `proofs/evidence/android.png` shows `SH-1 · 40 · v2` |
| Gate 1 iOS | **Blocked** (no macOS/iOS runtime); iOS bundle generated (3,897,570 B, sha256 `d0f1ddac…`) | `proofs/evidence/native-bundles.txt` |
| Gate 2 PostgreSQL reservations | **Verified** with caveat | `evidence/cold-checked.txt`, `reservations.mjs`: one winner, 150−100=50, adjacent interval OK, hold blocks dispatch. One earlier cold run deadlocked (`evidence/cold.txt`); rerun serialised lock ordering and passed |
| Gate 3 ingestion/CDC/replay | **Verified** (fixture) | `evidence/cdc.txt`, `integration.txt`: broker restart, exactly one history/effect, rollback absent, conflict quarantined |
| Gate 4 BFF real-time/cache | **Verified** (fixture) | `evidence/integration.txt`: versions 40/41/44, 403 for unauthorized, cache hit, Redis outage fallback |
| Gate 5 independent validation | **Verified** (fixture) | `evidence/decisions.txt`: all mutations rejected with predicate, zero intents |
| Gate 6 deterministic replay | **Verified** (fixture) | same history digest across hidden-loss variants, zero sends |
| Gate 7 integrated startup | **Partial** | cold 32 s / warm 23 s, heartbeat alert fired, no OOM, resource sample in `evidence/resources.txt`. Full application stack did not exist yet |
| Routing provider | **Blocked** externally | Google Routes returned 403 without credentials; synthetic fallback works (`evidence/routing.txt`) |
| Security scans | **Partial** | ruff, npm audit (0 high), unittest passed; gitleaks absent at proof time |

The interrupted action was installing/opening the Expo app on the emulator. This was
resumed: Expo Go 58 installed via `adb install`, Metro + snapshot exposed with
`adb reverse`, app rendered the shared Fleet fixture. Emulator was then shut down to
reclaim 1.1 GB RAM for application work.

## Implemented application (this repository)

P0 application per `docs/architecture.md`. Status is explicit: only items marked
implemented have code in this repository.

- `packages/contracts` — **implemented**: domain/API/event types, objective order,
  policy defaults, roles and permissions.
- `packages/domain` — **implemented**: unified projection, detection, eight typed skills,
  candidate composition, bounded scenarios, independent validator, lexicographic
  objectives, execution/reconciliation, deterministic hashing and replay.
- `packages/ui` — **implemented**: shared RN screens for fleet, cold chain, inventory,
  requirements, recovery plans, alerts, simulator, and fullscreen route modals.
- `apps/api` — **implemented**: authoritative Fastify service with PostgreSQL ledger +
  outbox, transactional reservations, authorization, simulated execution, telemetry
  ingestion, audit chain and Prometheus metrics. Memory store is an explicit test/dev
  adapter; PostgreSQL is the authoritative store.
- `apps/bff` — **implemented**: JWT/RBAC, versioned REST snapshots, Redis cache-aside,
  and WebSocket push from Debezium CDC.
- `apps/web` — **implemented**: Vite React shell + independently built `control-room`
  (including `NetworkReconfigGraph`, MapLibre/OSRM Fleet Control, and 3D Driver Nav) and
  `assurance` microfrontends, plus PWA (`manifest.webmanifest`, `sw.js`).
- `apps/native` — **implemented**: Expo SDK 58 app composing the shared `packages/ui`
  screens (`web`/`android`/`ios` exports verified; iOS runtime unverified on Linux).
- `apps/simulator` — **implemented**: deterministic seed and scenario driver using the
  normal ingestion path.
- `infra/` — **implemented & verified**: `docker-compose.yml` and `scripts/infra.sh`
  running PostgreSQL (logical replication), Redis, MongoDB, Redpanda, Debezium Connect,
  and Prometheus.

## Verified functionality

Recorded by the milestone commands below. Anything not listed here is unverified.

### Milestone 1 — pure decision core (2026-12-12)

Commands run from the repository root:

```
npx tsc --noEmit        # clean
npm run lint             # clean (ESLint flat config)
npx vitest run           # 27 tests passed
npm run check            # typecheck + lint + 27 tests passed
```

Covered by `tests/domain.test.ts` with hand-checkable oracles:

- exact-deadline receipt is on time; quality hold excludes supply; one minute late is late
  with zero shortfall; hour-9 receipt yields gap 50 for 350 demand; reserved stock reduces
  availability.
- cold breach prediction from a rising slope; an existing hold survives a later in-range
  sample.
- latest-start arithmetic: prep 5 + load 15 + travel 45 + inspection 10 = 75 minutes,
  latest 12:45, robust 12:25.
- supplier lead-time miss produces a draft with zero expected service.
- donor surplus honours reserve floor (100 free, 60 local commitment, 30% floor → 10).
- preemption denied without authority or credible policy evidence.
- validator mutations rejected: over-allocation, impossible arrival, stale version,
  forged objective, wrong role, forged evidence.
- no dispatch intents without all four gates; over-stock reservation rejected; late
  receipt credits only historical miss.
- replay determinism and input-order independence; infeasible demand reported explicitly;
  feasible transfer improves the baseline objective.


### Milestone 2 — authoritative API (2026-12-12)

```
npm run check            # typecheck + lint + 37 tests passed
npx vitest run           # domain 27, API 7, PostgreSQL 3
```

Verified by `tests/api.test.ts` and `tests/pg.test.ts`:

- dashboard snapshot and health/metrics endpoints; permissioned cycle returns 403 for a
  role without `plan:replan`.
- a deterministic cycle selects plans; dispatch before validation/reservation/
  authorization returns 409 with zero intents.
- validate → reserve → authorize → dispatch → execute succeeds; replay of execute returns
  409; holdings never over-allocate; a duplicate overlapping vehicle claim is rejected.
- telemetry is deduplicated by `eventId` and a 9.2 °C reading raises a cold-chain incident;
  incident acknowledgment is audited.
- PostgreSQL verified with real server binaries (`embedded-postgres`): schema including
  the `btree_gist` exclusion constraint, seed, cycle persistence, transactional
  reservation and overlap rejection. Docker daemon was unavailable on this host, so
  `docker compose` startup remains unverified.

## Active limitations / blockers

- iOS runtime unavailable on this Linux host. iOS is bundle-verified only. Recorded, not
  fabricated.
- External routing and supplier adapters are synthetic fixtures; no paid credentials.
  Provider outage and fallback behaviour is implemented and tested.
- Debezium/Redpanda require Docker; rootless Docker socket is non-default
  (`DOCKER_HOST` supplied by `scripts/infra.sh` discovery).
- Native runtime needs the emulator (1.1 GB RAM). Run only when RAM is available.

## Next task

Milestone 3: BFF and shared UI. Build `apps/bff` (JWT/RBAC, versioned REST snapshots,
Redis cache-aside, WebSocket push from CDC), `packages/ui` screens, then web shell and
native composition. Keep `npm run check` green and append exact evidence.

## Milestone 3 and 4 • application verification on 12 December 2026

This entry supersedes the earlier planned BFF and client sections. The working tree includes inherited uncommitted files on main at 0fe4957. No proof files were replaced. A takeover check passed 41 tests before changes. The later check passed strict TypeScript, lint and 47 tests, including a real PostgreSQL instance. The separate clean install passed 46 tests before the last GPS oracle was added.

- [x] Shared React Native control room, Vite shell, independently built Control room and Assurance, BFF commands and authenticated WebSocket. Chromium navigation and Android Expo Go sign-in and overview observed. iOS export succeeded, runtime unavailable.
- [x] Compose startup from empty volumes and a separate QA database. Debezium sent a committed outbox change through Redpanda. MongoDB archived the offset. Redis returned HIT followed by MISS after the change.
- [x] Regression fixes for split cargo on hold, repeated dispatch, pre-dispatch execution, donor custody and stale plans. The first integrated run incorrectly credited held cargo. Fresh runs credited 48 replacement doses, zero held units, leaving 72 doses. See submission/evidence/compose.txt.
- [x] Three synthetic hospital cases exercised the engine with separate memory stores. The failed vehicle reduced South capacity from 150 to 50. Reserve stock closed the gap, or 100 remained outstanding without it.
- [x] Local scans, benchmark, metrics and an unreachable endpoint alert. Three moderate npm advisories remain. All proof claims above concern synthetic operations.

## Next task

Follow docs/checklist.md for final audit, release evidence and human submission requirements.

## Milestone 5 — verified operator loop

50 tests passed across six files with strict TypeScript and ESLint. Chromium completed Supervisor → Demo → Temperature rise → Recovery → Reserve → Authorize → Dispatch → Execute → Demand → reset. Verified 48, outstanding 72. Both the real PostgreSQL stack and the sandbox exercised a dedicated reserve reefer. The current planner also excludes mutually competing recommendations. Unsent reservations are superseded on revision change. Sent work stays locked. The new two-service HTTP test covers Redis failure, role denial, replay and reset. The API now exports request duration, planning time, stale heartbeats, errors and fulfilment counts.

Next gate is a fresh final integration run, independent nearest-hub draft verification, release documentation and package inspection. Earlier sections describe historical states.

## Premium UI verification · feat/premium-ui · 44c4bbe

- Repaired inherited TypeScript and lint failures. Web shell, login, shared controls, overview, shipment, demand, alerts, stock, recovery and simulation use a quieter neutral palette. Light and dark web themes persist on this device. Ctrl/Cmd+K opens navigation.
- Explore uses the same BFF snapshot as the operator screens. GPS samples retain up to 120 observations per shipment. The shaded temperature band comes from the selected product. The supply diagram treats reservations as unverified. React Flow inspects dependencies. Assurance reads authenticated API metrics and BFF counters, with receipt time for recent events.
- npm run check passed 56 tests across seven files. Both Vite remotes built. The independent PostgreSQL run on 4470/4471, database sentinelviz, returned a Redis HIT then MISS, a committed plan.proposed over WebSocket and a Mongo archive offset. 48 replacements verified, original cargo held. See submission/evidence/visual-integration.txt. The pre-existing 4400/4401 processes were left alone.
- With a local demo already holding cold readings, Chromium installed and the existing proofs dependencies available, run BFF_PORT=4471 node scripts/visual-check.mjs. This reads the dashboard and runs the separate hospital comparison. 32 captures passed, including both themes, keyboard navigation, schematic fallback, GPS playback, graphs, 390px layout and service metrics. Current captures are in submission/evidence/ui. Android Expo Go on emulator-5580 exercised sign-in, overview, Explore, earlier GPS and facility selection. Emulator and Metro were stopped. Expo exports passed for Android, iOS and web. iOS runtime remains untested.
- Installed package metadata reports MapLibre GL 6.22.0 BSD-3-Clause, deck.gl 9.4.2 MIT, Turf bbox 7.5.1 MIT, React Flow 11.11.4 MIT and ECharts 6.1.0 Apache-2.0. Vite splits the 1.4 MB renderer, 863 KB analytics and 205 KB graph chunks from login (rounded uncompressed). The OpenFreeMap basemap uses OpenStreetMap data with attribution. Links are schematic unless window.__SC_CONFIG__.osrmPath specifies an approved same-origin OSRM proxy. No road provider was connected. The parser and origin restrictions were tested. Native uses an offline React Native schematic and a light palette, with no browser libraries.
- Remaining visual limits include native dark mode, marker clustering for large fleets, end-to-end trace correlation, and animation between hospital cases. Hospital outcomes are independent synthetic snapshots. No continuous exposure duration is inferred between sensor samples. No real dispatch, cloud publishing or submission performed.

### Second visual pass · feat/premium-ui
- [x] Replaced desktop navigation and overview with a Motion rail, Radix drawers, Manrope typography and responsive operational widgets. Preserved native navigation, role gates, live data and plan actions. Adaptations of Magic UI Number Ticker, React Bits SpotlightCard and shadcn/ui Sheet retain notices in apps/web/remotes/control-room. React Bits carries the Commons Clause.
- [x] Ran npm run check (56 passed), built web, exercised both themes against port 4471 with scripts/visual-check.mjs, inspected actual desktop and phone captures. Chromium recorded the first interaction pass.
- [x] Refined mobile map fit and marker separation, analytical transitions, role-aware actions, stock counts and selected-demand coverage. Client controls share the same presentation checks across Recovery, Assurance and native. The API remains authoritative.
- [x] Captured 1920×1080, 1440×900, 820×1180 and 390×844 web views in both themes. Inspected the captures and recording against the supplied references. The recording includes an injected temperature excursion, three GPS samples, plan selection, simulated execution, confirmed partial receipt and replanning. See `submission/evidence/pass2` and the reproduction commands in `SUBMISSION.md`.
- [x] Ran `npm run check` with 57 tests across seven suites, built both web remotes, exported Expo web, Android and iOS, and ran `npm run scan`. Gitleaks found no secrets in the scanned paths. npm reported three moderate findings through Expo and minimatch. No forced dependency changes.
- [ ] Remaining limits include native device review of this pass, large-fleet clustering and live road provider verification. The existing port 4401 demo supplied temperatures without GPS coordinates. Its data was preserved. Recording used a fresh resettable in-memory simulator on 4491. No real shipments, external submission or publication.

### Role workspaces · feat/premium-ui
- [x] Supervisor opens Command Center, dispatcher opens Fleet Control, buyer opens Inventory Operations and driver opens My delivery. Configured users and production use credentials. Demo role selection is available only with the development user store.
- [x] Driver access is limited to assigned deliveries and structured issue reports. Provision a stable user ID matching the shipment driver key (demo Asha). The API checks assignment on reads and reports. Reports enter the audit log and supervisor notifications without changing custody or granting service credit. No driver receipt endpoint exists.
- [x] `npm run check` passed 61 tests in eight suites, including cross-role dispatch, forged identity, assignment isolation and WebSocket rejection. Built both web remotes and exported Expo Android, iOS and web. No connected native device was available.
- [x] Ran `BFF_PORT=4501 node scripts/role-check.mjs` on an isolated memory simulator, including the `--expect-hold` variant after cold injection. Inspected light and dark Chromium captures at 1440×900 and 390×844 plus 320×700 driver. Evidence lives in `submission/evidence/roles/`. The script submits a delay report.
- [x] Ran `scripts/capture-ui.mjs --inject-cold --record --execute` and `scripts/visual-check.mjs` on the same simulator. Approved recovery verified 48 of 120 doses on time, leaving 72 short, then replanned. This pass did not rerun the persistent CDC stack.

### Live Operations, Simulation Isolation & Production Audit · feat/premium-ui
- [x] Enforced strict mode binding across API (`apps/runtime.ts`, `operating_environment` DB guard), BFF (`mode:`-prefixed JWT secret, `bff:${mode}:dashboard:...` Redis keys, `sentinel_${mode}.public.outbox` CDC topics, `history_${mode}` Mongo collections), and Web shell (`#enter` session clear on cross-environment switch).
- [x] Live Operations starts empty with real system clock, rejects `sim-*`/`scenario-driver`/future telemetry, enforces supervisor-only manifest onboarding (`POST /api/manifest` + UI JSON/file importer), enforces supervisor-only critical incident acknowledgement, and returns 409 for unconfigured physical dispatch/receipt adapters while keeping auth checks intact.
- [x] Simulation mode provides isolated sandbox clock controls (`start`, `pause`, `resume`, `advance`), disruption injections (`delay`, `cold`, `stall`, `shortage`, `failure`, `hospital`, `compound`), and safe `reset` without touching Live records.
- [x] Added `tests/environments.test.ts`; `npm run check` passed 64 tests across nine suites (TypeScript + ESLint + Vitest, including `embedded-postgres`). Web build and Expo exports (`web`, `android`, `ios`) passed.
- [x] Verified paired stack (`4600/4601` Simulation + `4610/4611` Live) via `scripts/env-verify.mjs` (captures + `environments-walkthrough.webm` in `submission/evidence/environments/`), Prometheus alert transition (`inactive -> pending -> firing -> inactive` via `scripts/alert-proof.sh`), and `npm run scan` (0 high/critical advisories, 0 gitleaks findings; 3 moderate dev/CLI advisories remain in `expo` -> `@expo/fingerprint` -> `minimatch`). Documented backup/restore in `docs/operations.md`.

### Kerala Simulation, Driver Map & Final Verification · feat/premium-ui
- [x] Expanded Simulation dataset (`packages/domain/src/kerala.ts`) to a 9-hub/site, 8-vehicle, 10-shipment, 16-requirement Kerala cold-chain & distribution corridor preserving exact oracle invariants (`R-VAX`: 48/120 verified, 72 short).
- [x] Added simulation speed (`1×`, `2×`, `5×`) with live moving GPS telemetry ingestion, `normal` + `infeasible` scenarios, OSRM route caching (`routing.ts`), vehicle status filters (`All`, `Healthy`, `Delayed`, `Hold`), semantic marker coloring, and `Recenter` control (`Geo.tsx`).
- [x] Built interactive web Driver workspace (`DriverView.tsx`) using MapLibre + OpenFreeMap with schematic fallback, completed vs remaining corridor legs, `start_trip` and `mark_arrived` endpoints (`POST /api/v1/delivery/status`), quality-hold `409` handover enforcement, and mobile-first responsive sheets (`360–430px` & desktop 2-column), alongside upgraded `DeliveryScreen.tsx` for React Native.
- [x] Enhanced Live Operations onboarding (`Desktop.tsx`, `POST /api/v1/records`, `POST /api/telemetry`) with downloadable JSON manifest template, live JSON validation preview, quick-create intake drawer, and contextual empty states across all tabs.
- [x] Re-verified `npm run check` (**67/67 tests across 9 suites**), `npm run build:web`, Expo `web`/`android`/`ios` exports, `npm run scan`, `scripts/alert-proof.sh`, `scripts/env-verify.mjs`, `scripts/rehearse-e2e.mjs` (25/25 steps passed), independent unseen-network audit & strategy comparison, responsive viewports (`1920` down to `360px`), tab switch timings (`44–120 ms`, `p50=58 ms`, `p95=91 ms`), and updated [submission/Sentinel.pptx](submission/Sentinel.pptx) and acceptance artifacts.

### Aethron team provisioning and release verification · main · 2026-12-13

- [x] fc52112 added supervisor-created Live accounts, role-specific intake, site-scoped warehouse writes, one-click sandbox login, persisted drafts, Live time boundaries and a correlated CDC trace.
- [x] e977d1f fixed same-site order identity and the Live dispatch message. Browser retest approved ORD-5 separately, with 12 reserved and zero served. npm run check passed 68 tests across 9 files. Both web remotes built. Rehearsal passed 25 steps. All Expo targets exported. Android API 35 started SH-2 through Expo Go.
- [x] Replaced the presentation with 18 editable slides and notes, and updated Slides 3, 4, and 11 with the isometric 3D login (`4601` Sim / `4611` Live), uncluttered Fleet Control OSRM map, and Driver 3D OSRM turn-by-turn navigation (`Quicksand` + `JetBrains Mono`) alongside `68/68` passing tests. Current commands and captures are indexed in submission/COMPLETE-TECHNICAL-DEMONSTRATION.md and submission/FINAL-ACCEPTANCE-REPORT.md.
- [ ] External prerequisites remain for iOS runtime, real devices and dispatch adapters, production hardening and the participant’s own narration. Recheck the organizer cutoff before official submission.

The GitHub clone at 22d44b9 passed npm ci, check, web build, pair startup with new credentials, all 25 rehearsal steps and browser verification on existing Compose infrastructure. The multi-commit CI run could not resolve the Gitleaks scan range with a shallow checkout. The workflow now fetches full history. See submission/evidence/CLEAN-CLONE-VERIFICATION.md.

### Adaptive Network Reconfiguration Graph, PWA & Assurance Polish · main · d8b4d14

- [x] Added `NetworkReconfigGraph.tsx` inside `Recovery.tsx` with **Selected plan** / **Compare alternatives** views showing held shipments (`0 credit`), eligible donor hubs (`donorFloor` protection), composed skill actions, rejected gate details, and explicit unmet shortfalls.
- [x] Verified compound disruption (`Cold Breach` → `Reserve → Authorize → Dispatch` → `Demand surge`) in Chromium (`submission/evidence/current/ui-recovery-reconfig.png`) with 1:1 PostgreSQL (`outbox=486`) → Debezium/Redpanda → MongoDB (`history_simulation=486`) archival.
- [x] Added PWA installability (`manifest.webmanifest`, `sw.js`, icons) and `BFF_HOST=0.0.0.0` in `scripts/environments.sh`, removed internal infra jargon from `AssuranceApp.tsx`, and scoped `apps/native/metro.config.js` `watchFolders` to avoid `proofs/` `EACCES`.
- [x] Updated `submission/Aethron-Network.pptx`, `submission/COMPLETE-TECHNICAL-DEMONSTRATION.md`, and `QUICK-START-RECORDING.md`; `npm run check` passed (`9/9` test files, `68/68` Vitest tests, `tsc --noEmit`, `eslint .`).

### Dock receipt integrity parity · 2026-12-25

- Synthetic authoritative API oracles reproduced three prior in-memory receiving defects: an H7 driver arrival backdated a receipt verified at H15 past the H14 deadline (100 incorrectly credited on time), a receipt before the eligibility window counted a requirement update and lost uncredited physical stock, and expired/restricted batches could be accepted.
- The in-memory receiving path now uses its operational clock at verification, checks batch availability and exclusive expiry before mutating any cargo, and shares the persistent store's receipt allocation helper. Both paths debit only actual applied on-time/late service and stage all remaining units at destination. Equal deadlines have a stable requirement-ID tie-break.
- Actual API and local PostgreSQL fixtures verify 100 late / 100 historical misses / 0 on time, early 100 held as stock rather than service, 60 verified eligible / 40 future stock conservation, inclusive deadline, expired/quarantined rejection with no state mutation, and repeated receipt rejection. No actual physical dispatch, receiving adapter, live customer data, production rollout or general exactly-once delivery was involved.
- Local evidence: 64 non-PostgreSQL tests across eight suites and nine real PostgreSQL/environment tests across two suites passed using the repository's locked direct backend dependency versions (minimal dependency installation). In the restricted cloud, the two database test copies used distinct disposable directories, loopback TCP ports and disabled Unix socket creation; exact application code and assertions were retained. Full workspace installation/build/check is delegated to normal repository CI rather than claimed from a partial local environment.

### Driver transition audit continuity

Driver start and dock-arrival records in PostgreSQL now append through the same transaction-scoped, locked audit writer as other operations. They preserve the operational timestamp, link to the preceding record by insertion order, and hash the full audit body. An actual PostgreSQL API regression creates a preceding cycle audit, tests wrong-driver and duplicate transition rejection, then validates both accepted transitions and their chain links and recomputed hashes. This does not rewrite pre-existing records with broken links; those remain historical integrity gaps. The existing deterministic hash is not a cryptographic signature or independently tamper-proof log.
