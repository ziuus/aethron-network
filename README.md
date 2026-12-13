# Aethron Network

**Intelligence in motion.**

Aethron Network is an adaptive supply chain intelligence platform that protects fulfilment commitments through continuous anomaly detection and composable recovery skills. The system tracks refrigerated deliveries, flags temperature and delay risks, drafts replenishment plans, and measures outstanding demand after verified execution.

## Run the sandbox

Use Linux, Node 22 (tested on 22.23.3), npm, Bash and OpenSSL. Run from the repository root as a regular user. Leave database variables and the local .env file unset for this mode.

```sh
npm ci
npm run dev
```

Open [Sentinel](http://127.0.0.1:4401). Choose **Supervisor → Open demo**. The API listens on 4400. Startup builds the shell and two remotes. After installation this mode needs no cloud service, model, routing provider or container. Ctrl+C stops both servers. Restarting the sandbox resets its data.

1. Open Inventory for automatic reorder suggestions. Check Shipments for the starting temperature.
2. Choose Demo → Temperature rise. Inspect the hold under Shipments and the supervisor queue under Alerts.
3. Under Recovery choose the 48-unit transfer to the clinic. Inspect Decision details, then Reserve → Authorize → Dispatch → Execute.
4. Demand shows 48 verified doses and 72 still short. Use Show history in Recovery to review the receipt.
5. Compare backup options in Demo for a separate hospital exercise. Reset demo → Confirm reset before trying Stationary GPS.

A second terminal can run `npm run simulate` on a **fresh** sandbox instead of the manual steps. Use `npm run simulate -- --no-dispatch` to stop for review or `npm run simulate -- --stall` for a stationary truck. Replayed event IDs are deduplicated. A new cycle can still propose work. `npm run compound` runs the hospital cases independently.

## Run with persistence and CDC

Use Docker Compose v2 and curl. Stop the sandbox first or use different API_PORT and BFF_PORT values in both shells. The local Compose configuration uses trust authentication on loopback. Never expose these services to a public network.

```sh
test -f .env || cp .env.example .env
npm run infra:up
npm run seed
npm run dev
```

Seed once on a fresh database. Existing data is preserved and a repeat seed exits with an error. In a second terminal run `npm run verify:stack` once before other mutations. It actually dispatches and completes a synthetic transfer. Watch for a dashboard HIT, plan.proposed, an archived offset, a cache MISS and 48 verified doses. Use [Connect status](http://127.0.0.1:38083/connectors/sentinel/status) if startup fails. Ctrl+C then `npm run infra:down` preserves volumes. Move .env aside and restart for the disposable sandbox. Source only trusted shell configuration in .env.

## Run paired Live Operations & Simulation (full stack)

Requires Docker Compose v2 and curl:

```sh
npm run infra:up
bash scripts/environments.sh
cat .sentinel/live-password
```

- **Simulation Sandbox**: [http://127.0.0.1:4601](http://127.0.0.1:4601) (API `:4600`, demo roles enabled)
- **Live Operations**: [http://127.0.0.1:4611](http://127.0.0.1:4611) (API `:4610`, login `supervisor@localhost`)

## Mobile

Use the same BFF as web. With a compatible Expo Go client and Android emulator, run `adb reverse tcp:4401 tcp:4401`, then `cd apps/native` and `EXPO_PUBLIC_API_URL=http://127.0.0.1:4401 npx expo start --android`. Reverse Metro's port too if using localhost. For iOS use a Mac with Xcode and the simulator, set the same URL and run `npx expo start --ios`. Linux verification covers iOS export only. Expo consumes shared screens at build time.

## Verify

- `npm run check` runs strict TypeScript, ESLint and Vitest. Embedded PostgreSQL needs port 55432 and a non-root account. Avoid simultaneous runs.
- `npm run build:web` builds the web shell and both Vite remotes. From apps/native run `CI=1 EXPO_OFFLINE=1 npx expo export --platform all --max-workers 2`.
- `npm run scan` uses the npm public advisory registry and local Gitleaks. See [operations](docs/operations.md) for static analysis.
- `npm run monitor -- --watch` checks API metrics every ten seconds. Inspect [API metrics](http://127.0.0.1:4400/metrics) and [BFF health](http://127.0.0.1:4401/health). Set API_URL to monitor another instance.
- `npm run benchmark` measures a warmed deterministic planning cycle on synthetic data.

## Engineering and submission

[Architecture](docs/architecture.md) · [Decision specification](docs/decision-specification.md) · [Operations and Java integration](docs/operations.md) · [Progress](docs/implementation-progress.md) · [Demo script](submission/demo.md) · [PowerPoint](submission/Sentinel.pptx) · [Final Acceptance Report](submission/FINAL-ACCEPTANCE-REPORT.md) · [**Submission summary**](SUBMISSION.md)

This platform separates **Live Operations** (real clock, empty baseline, authenticated manifest/telemetry, adapters blocked at HTTP `409` until configured) from **Simulation** (synthetic GPS, modeled travel, demo roles, simulated receipts, and reorder drafts). Keep the original compatibility fixtures in `proofs/` separate from the current application evidence.

---

**67 tests passing** · **PostgreSQL + MongoDB + Redis + Debezium CDC** · **4 Role Workspaces + Driver Map** · **Live + Kerala Simulation Isolated** · **Web + Android + iOS Exports** · **Prometheus Alerting Verified**
