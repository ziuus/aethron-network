# Implementation progress

Updated: 2026-12-12 (takeover session)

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
- `packages/ui` — **planned**: shared RN screens for fleet, cold chain, inventory,
  requirements, recovery plans, alerts and simulator.
- `apps/api` — **planned**: authoritative Fastify service, PostgreSQL ledger + outbox,
  Mongo telemetry, Kafka ingestion + consumers, orchestrator cycle, reservations,
  authorization, simulated execution, metrics.
- `apps/bff` — **planned**: JWT, REST snapshots, Redis cache, WebSocket push from CDC.
- `apps/web` — **planned**: React shell + independently built microfrontends.
- `apps/native` — **planned**: Expo app using the same screens.
- `apps/simulator` — **planned**: deterministic seed/scenario driver.
- `infra/` — **planned**: Compose (Postgres logical, Redpanda, Debezium Connect, MongoDB,
  Redis, Prometheus).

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


## Active limitations / blockers

- iOS runtime unavailable on this Linux host. iOS is bundle-verified only. Recorded, not
  fabricated.
- External routing and supplier adapters are synthetic fixtures; no paid credentials.
  Provider outage and fallback behaviour is implemented and tested.
- Debezium/Redpanda require Docker; rootless Docker socket is non-default
  (`DOCKER_HOST` supplied by `scripts/infra.sh` discovery).
- Native runtime needs the emulator (1.1 GB RAM). Run only when RAM is available.

## Next task

Milestone 2: authoritative API. Add PostgreSQL schema/migrations and the reservation
transaction, then outbox/ingestion and the orchestrator cycle around `packages/domain`.
Keep `npm run check` green and append a new milestone entry with exact command output.
