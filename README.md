# Aethron Network

**Intelligence in motion.** Adaptive supply chain intelligence for cold-chain deliveries. Track shipments, detect delays and temperature breaches, protect donor stock and verify how much demand the team actually served.

[Presentation](submission/Aethron-Network.pptx) · [Recording guide](submission/COMPLETE-TECHNICAL-DEMONSTRATION.md) · [Acceptance matrix](submission/FINAL-ACCEPTANCE-REPORT.md) · [Browser walkthrough](submission/evidence/environments/environments-walkthrough.webm)

![Aethron Network command center](submission/evidence/current/sim-Supervisor.png)

## Start the local pair

Use Node 22, npm, Docker Compose v2, curl, OpenSSL and Bash. Run as a non-root user. The local databases use trusted loopback connections. Do not expose these ports publicly.

```bash
npm ci
npm run infra:up
bash scripts/environments.sh
```

- [Try Simulation](http://127.0.0.1:4601) opens a sandbox role in one click from the isometric 3D login (and installs as a PWA on desktop or Android Chrome via `adb reverse tcp:4601 tcp:4601`). Choose **Supervisor → Demo → Reset demo → Confirm reset** for a fresh network. Run **Shipment delay** and **Temperature rise**. In **Recovery**, inspect the interactive `NetworkReconfigGraph` (**Selected plan** / **Compare alternatives**) to review the 48-dose proposal, reserve, authorize, dispatch and execute. Verify 48 served and 72 outstanding.
- [Live Operations](http://127.0.0.1:4611) starts empty on first launch. In a private second terminal run `cat .sentinel/live-password` for the local bootstrap account **supervisor@localhost**. Do not record or commit the password. Select **Set up operations** or **Operations → Location**, then **Team → Create account**. Assign an actual location to each Warehouse Manager. Send each generated password privately. All roles use this same sign-in page.
- Supervisors configure sites, products, vehicles and demand. Warehouse staff add eligible batches and inspect dock receipts. Dispatchers assign a batch, vehicle and driver on the Fleet Control map with OSRM road advisories (falling back to schematic geometry when no OSRM proxy is configured). Drivers see their assigned trips with 3D OSRM turn-by-turn navigation in a `Quicksand` + `JetBrains Mono` interface. Live accepts manual or authenticated gateway readings. A human can record inspection. Physical fleet dispatch, automatic receiving, iOS runtime verification and supplier integrations remain unavailable.
- For separate browser testing run `AETHRON_REHEARSAL=1 SKIP_BUILD=1 bash scripts/environments.sh` after the build. QA uses 4701 and 4711, separate databases and .sentinel/qa. The [guide](submission/COMPLETE-TECHNICAL-DEMONSTRATION.md) includes full sample inputs. Keep operational data out of the sandbox.

Stop each foreground launcher with Ctrl+C. Use `docker compose stop` to stop local dependencies without removing volumes. Keep .sentinel private. The paired launcher provisions local credentials. Production must configure explicit credentials, services and environment bindings. This is a demonstration stack.

## Scenario CLI

The simulator exercises the recovery gates through HTTP in Simulation only. To target the API of the local pair (not the BFF), run this in a private terminal from the repository root. It sets the matching sandbox credentials without printing them:

```bash
API_URL=http://127.0.0.1:4600 \
  API_SERVICE_KEY="$(cat .sentinel/simulation-api)" \
  TELEMETRY_API_KEY="$(cat .sentinel/simulation-telemetry)" \
  npm run simulate -- --no-dispatch
```

Replace `--no-dispatch` with `--stall` for the stationary telemetry case.

Both flags are planning-only; they intentionally stop before validation, reservation, authorization, dispatch or execution. Running without either flag expects a complete simulated execution. No selected or executable plan, missing dispatch intents or reports, or partial/failed/unknown outcomes return a nonzero exit code. Inspect the sandbox's recorded state before retrying an uncertain attempt. Completed action reports are not proof that all demand was served; inspect verified service and outstanding demand separately.

## Verify

```bash
npm run check
npm run build:web
npm run benchmark
npm run scan
(cd apps/native && CI=1 EXPO_OFFLINE=1 npx expo export --platform all --max-workers 2)
```

Tests need port 55432 free. The scan needs Gitleaks. On a fresh pair run `node scripts/rehearse-e2e.mjs` and `node scripts/trace-recovery.mjs` separately. Both reset Simulation. The first requires an empty primary Live environment. Never erase active records for a test. The [technical walkthrough](submission/COMPLETE-TECHNICAL-DEMONSTRATION.md) covers Chromium setup, alerts and emulator commands.

## Source map

- [Web shell](apps/web), [Expo](apps/native) and [shared UI](packages/ui) use common [contracts](packages/contracts).
- The [BFF](apps/bff) checks sessions and pushes invalidations. The [API](apps/api) owns transactions. The [Aethron Engine](packages/domain) projects service and evaluates bounded alternatives.
- [Infrastructure](infra), [architecture](docs/architecture.md), [decision specification](docs/decision-specification.md) and [operations](docs/operations.md) document the supporting system.

Existing sentinel_* database names, topic prefixes, credentials directory, browser storage keys and historical alert names preserve compatibility. Historical proofs retain their original labels. Use the current acceptance matrix for release claims.
