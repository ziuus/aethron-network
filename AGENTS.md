# AGENTS.md — Aethron Network supply chain intelligence platform

## Product objective
Hackathon Brief #15 application: a requirement-centric, time-sensitive, closed-loop
cold-chain and supply-recovery platform. Shipments, vehicles, warehouses and purchase
orders are mechanisms. The system protects the fulfilment of underlying requirements at
the right location, quantity, quality and time while minimising cascading loss.

## Sources of truth
1. `docs/decision-specification.md` — the authoritative decision model (objective tiers,
   equal-time convention, evidence rules, skill contracts, failure paths, oracles).
2. `docs/implementation-progress.md` — current state, verified evidence, next task.
3. `docs/architecture.md` — implemented boundaries, schemas, API/event contracts.
4. `proofs/` — the original compatibility fixtures and evidence. Do not delete; they are
   historical proof artefacts. New code lives in `packages/`, `apps/` and `infra/`.

## Architecture boundaries
- `packages/contracts` — domain, API and event types shared by every process.
- `packages/domain` — pure, deterministic decision engine (feasibility projection,
  detection, eight recovery skills, candidate composition, scenarios, independent
  validator, objective comparison, execution/reconciliation). No I/O.
- `packages/ui` — shared React Native screens used by web (react-native-web) and native.
- `apps/api` — authoritative Fastify service: PostgreSQL ledger, outbox, ingestion,
  orchestrator cycle, reservations, authorization, simulated execution, telemetry
  projection, metrics. One logical orchestrator, modular code.
- `apps/bff` — dedicated Backend-for-Frontend: JWT/role enforcement, versioned REST
  snapshots, Redis cache, WebSocket push fed by genuine Debezium CDC.
- `apps/web` — shell host plus independently built/replaceable web microfrontends.
- `apps/native` — Expo app (Android/iOS) composing the same shared feature package.
- `apps/simulator` — deterministic seed and scenario driver using the normal ingestion path.

## Mandatory invariants (never regress)
- One unified feasibility evaluator serves normal operation, proactive risk and recovery.
- Eight skills are typed composable capabilities, not services/agents: reallocate,
  reroute, reschedule, acquire, split/combine, protect/restrict, reconcile,
  investigate/verify.
- The decision path is deterministic and works without any LLM, paid API or agent
  framework. Ties break deterministically.
- Objective hierarchy is lexicographic and follows spec §6. Historical misses never
  become prospective credit; already-late demand cannot silently displace a protected
  commitment. Preemption requires scoped authority and credible policy evidence.
- No dispatch without independent validation, transactional reservation, authorization
  and a fresh version check. Rejected/violating plans produce zero dispatch intents.
- Quantity is conserved: no negative stock, no over-allocation, no duplicate custody.
- Physical arrival alone does not earn service credit; usable, in-window service does.
- Evidence is time-stamped; late corrections retain earlier as-known decisions.
- Replay suppresses external sends. Duplicate events must be idempotent.

## Engineering conventions
- TypeScript strict, ESM, npm workspaces. `tsx` runs services; Vite/esbuild builds web.
- Pure domain functions: pass state in, return new values, no clock/DB/network access.
- SQL is parameterised. Money/quantities are integers or exact decimals, never floats
  for ledger arithmetic. Timestamps are UTC `timestamptz`.
- All external inputs are schema-validated. Roles are checked on the BFF and re-checked
  in the authoritative API transaction.
- Keep mock/simulated boundaries explicit in code and docs. Never label a simulation as
  an external integration.

## Testing requirements
- `npm test` must pass: domain oracles (spec §8), validator mutations, reservation
  races, replay determinism, objective fixtures, API/BFF smoke.
- `npm run check` (typecheck, lint, tests) must pass before a milestone is recorded.
- New domain behaviour needs an oracle-style test with hand-checkable numbers.
- Do not weaken or delete a failing test to make a milestone pass.

## Resuming development
Read this file, `docs/implementation-progress.md`, then run `npm run check`. Start at the
"Next task" section. Compatibility evidence beyond the recorded gates is not implied.
