# Architecture

## Runtime topology

```
Web shell (MFE host) ─┐
Expo native app ──────┼── HTTPS/WS ──> BFF (JWT, scopes, cache, CDC push)
                      │                    │ internal REST + service token
                      │                    v
Devices/simulator ──> API ingest ──> Kafka raw telemetry ──> API telemetry consumer
                                           │                     │
                                           v                     v
                                     MongoDB raw history   PostgreSQL ledger + outbox
                                                                 │
                                                     Debezium log-based CDC
                                                                 │
                                                       Kafka CDC topics ──> BFF WS
Prometheus <── /metrics (API, BFF, consumer lag)          Redis cache (versioned reads)
```

One logical orchestrator in `apps/api` owns the decision cycle. The domain engine is pure
and deterministic; every cycle takes an immutable snapshot plus policy/evidence cut and
returns plans, alerts and drafts. The BFF is a separate process and cannot mutate the
ledger directly.

## Persistence

PostgreSQL is authoritative for products, batches, custody holdings, claims, requirements,
resource calendars, plans/actions, incidents, approvals, dispatches, audit and outbox.
MongoDB stores raw device telemetry and immutable evidence payloads. Redis caches BFF read
views; losing it degrades latency, never authority. Kafka carries raw telemetry and the
Debezium change stream.

Key constraints:

- `holdings.qty >= 0`, unique `(batch_id, location_id)`.
- `claims` sum per holding checked inside the reservation transaction (`SELECT … FOR UPDATE`).
- `resource_claims` uses `EXCLUDE USING gist (resource_id WITH =, during WITH &&)` for
  exclusive vehicle/dock intervals.
- `outbox` is written in the same transaction as the domain mutation. Debezium publishes
  committed rows only (pgoutput). Rolled-back transactions never appear.
- `processed_events` (source, event id) makes consumers idempotent.
- `requirements.served_qty` and `historical_miss_qty` are separate; a late receipt can
  reduce outstanding backlog but never erases the recorded miss.

## Decision cycle

1. Ingest evidence (telemetry/incident/plan boundary), deduplicate, persist raw payload.
2. Build snapshot: holdings, allocations, shipments, resources, requirements, policies.
3. Detect (threshold, trend, predictive feasibility, invariant, evidence integrity) and
   record incidents with cause/impact quadrants.
4. Project requirements with the unified evaluator; compute donor surplus, transport
   feasibility, decision slack.
5. Generate candidates using the eight skills; each candidate binds the common action
   contract (evidence, versions, quantities, interval, cost, risk, authority, idempotency,
   completion predicate, correction).
6. Replay candidates over the declared joint scenarios (nominal + adverse), keep the
   componentwise worst objective tuple, lexicographic selection with deterministic ties.
7. Independently validate the incumbent from underlying facts.
8. Transactionally reserve stock, exclusive identities, intervals and spend headroom.
9. Authorize (role + scoped limits), dispatch with stable external IDs, verify outcomes.
10. Reconcile partial/failed execution; recompute outstanding balance and replan.

Coverage, search, evidence and authority axes are reported separately on every plan.

## API contracts (BFF)

- `POST /api/auth/login` → `{token, user}`.
- `GET /api/dashboard` → network snapshot (requirements, shipments, alerts, plans, holdings).
- `GET /api/shipments`, `GET /api/shipments/:id/telemetry`.
- `GET /api/inventory`, `GET /api/requirements`, `GET /api/alerts`, `GET /api/plans`.
- `POST /api/plans/:id/authorize`, `POST /api/plans/:id/execute`,
  `POST /api/plans/:id/replan`.
- `POST /api/alerts/:id/ack`, `POST /api/drafts/:id/commit`.
- `POST /api/simulator/scenario` (admin), `POST /api/simulator/reset`.
- `WS /ws?token=…` → `{type, version, payload}`; authorized scope only.

## Event contracts

- `telemetry.raw` — `{eventId, source, shipmentId, observedAt, tempC, lat, lon, seq}`.
- `outbox` / CDC `supplychain.public.outbox` — Debezium envelope; `after.payload` is
  `{id, type, aggregate, version, payload, occurredAt}`.
- Domain types: `shipment.updated`, `incident.detected`, `plan.proposed`,
  `plan.reserved`, `plan.authorized`, `plan.dispatched`, `plan.verified`,
  `requirement.updated`, `alert.created`, `draft.created`, `audit.appended`.

## Security

JWT HS256 with role claims; scoped permissions (operator, supervisor, quality, buyer,
dispatcher, demand_owner, admin). Device ingestion uses a separate API key. All commands
re-check authority in the authoritative transaction. Secrets come from environment.
CI runs typecheck, lint, tests, `npm audit`, gitleaks and Trivy filesystem scan.
