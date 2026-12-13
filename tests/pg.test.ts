import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import EmbeddedPostgres from 'embedded-postgres';
import type { FastifyInstance } from 'fastify';
import { demoSnapshot, runCycle } from '@sc/domain';
import { createPgStore, type PgStore } from '../apps/api/src/pg-store';
import { buildServer } from '../apps/api/src/server';

const NOW = '2026-11-12T08:00:00.000Z';
const PORT = 55432;
const URL = `postgres://sc:sc@localhost:${PORT}/supplychain`;

describe('postgres ledger', () => {
  let pg: EmbeddedPostgres;
  let store: PgStore;
  let app: FastifyInstance;

  beforeAll(async () => {
    pg = new EmbeddedPostgres({
      databaseDir: '/tmp/opencode/sc-pg-integration',
      port: PORT,
      user: 'sc',
      password: 'sc',
      persistent: false,
      autoRehydrateSymlinks: true,
      onLog: () => {},
      onError: () => {},
    });
    await pg.initialise();
    await pg.start();
    await pg.createDatabase('supplychain');
    const schema = readFileSync('infra/db/schema.sql', 'utf8');
    const client = pg.getPgClient('supplychain');
    await client.connect();
    await client.query(schema);
    await client.query("INSERT INTO operating_environment(mode,simulated_at) VALUES('simulation',$1)",[NOW]);
    await client.end();
    store = await createPgStore(URL, () => NOW);
    await store.seed(demoSnapshot(NOW));
    app = buildServer({ store });
    await app.ready();
  }, 120_000);

  afterAll(async () => {
    await app?.close();
    await store?.close();
    await pg?.stop();
  }, 60_000);

  it('seeds and reads back the demo network', async () => {
    const snapshot = await store.loadSnapshot();
    expect(snapshot.requirements.length).toBe(5);
    expect(snapshot.holdings.find((h) => h.batchId === 'B-MILK-C')?.onHand).toBe(360);
  });

  it('runs the full plan lifecycle with transactional reservations', async () => {
    const headers = { 'x-actor-id': 'sam', 'x-actor-role': 'supervisor' };
    const cycle = await app.inject({ method: 'POST', url: '/api/v1/cycle', headers });
    expect(cycle.statusCode).toBe(200);
    expect(cycle.json().selected.length).toBeGreaterThan(0);
    const planId = cycle.json().selected[0].id;

    const validated = await app.inject({ method: 'POST', url: `/api/v1/plans/${planId}/validate`, headers });
    expect(validated.json().validation.passed).toBe(true);
    const reserved = await app.inject({ method: 'POST', url: `/api/v1/plans/${planId}/reserve`, headers });
    expect(reserved.json().reservation.status).toBe('reserved');
    const authorized = await app.inject({ method: 'POST', url: `/api/v1/plans/${planId}/authorize`, headers });
    expect(authorized.json().authorization.decision).toBe('authorized');
    const dispatched = await app.inject({ method: 'POST', url: `/api/v1/plans/${planId}/dispatch`, headers });
    expect(dispatched.json().intents.length).toBeGreaterThan(0);
    const executed = await app.inject({ method: 'POST', url: `/api/v1/plans/${planId}/execute`, headers });
    expect(executed.statusCode).toBe(200);

    const snapshot = await store.loadSnapshot();
    for (const holding of snapshot.holdings) {
      expect(holding.reserved + holding.encumbered + holding.unavailable).toBeLessThanOrEqual(holding.onHand);
    }
    const stored = await store.getPlan(planId);
    expect(stored?.status).toBe('verified');
    if ((stored?.actions ?? []).some((a) => a.resourceClaims.length > 0)) {
      expect(snapshot.claims.length).toBeGreaterThan(0);
    }
  });

  it('rejects a second overlapping reservation for the same vehicle', async () => {
    const snapshot = await store.loadSnapshot();
    const actor = { id: 'sam', role: 'supervisor' as const, permissions: ['plan:execute'] };
    const stale = snapshot.plans.find((p) => p.status === 'validated' && p.snapshotVersion < snapshot.version);
    expect(stale).toBeDefined();
    expect((await store.reserve(stale!.id, actor)).status).toBe('rejected');
    const cycle = runCycle(snapshot);
    await store.saveCycle(cycle);
    const candidate = cycle.plans.find(
      (p) =>
        p.status === 'validated' &&
        !p.actions.some((a) => a.kind === 'acquire') &&
        p.actions.some((a) => a.resourceClaims.length > 0),
    )!;
    expect(candidate).toBeDefined();
    const first = await store.reserve(candidate.id, { id: 'sam', role: 'supervisor', permissions: ['plan:execute'] });
    expect(first.status).toBe('reserved');
    const plan = await store.getPlan(candidate.id);
    expect(plan).toBeDefined();
    if (!plan) return;
    const duplicate = {
      ...plan,
      id: `${plan.id}-dup`,
      status: 'proposed' as const,
      reservation: undefined,
      authorization: undefined,
      dispatch: undefined,
    };
    duplicate.actions = plan.actions.map((a) => ({ ...a, id: `${a.id}-dup` }));
    await store.savePlan(duplicate);
    const second = await store.reserve(duplicate.id, { id: 'sam', role: 'supervisor', permissions: ['plan:execute'] });
    expect(second.status).toBe('rejected');
  });

  it('releases unsent reservations transactionally on new evidence and preserves a cold hold', async () => {
    const before = await store.loadSnapshot();
    expect(before.holdings.some((h) => h.reserved > 0)).toBe(true);
    await store.ingestTelemetry([
      {
        eventId: 'pg-freeze',
        source: 'device',
        seq: 1,
        shipmentId: 'SH-1',
        tempC: 1,
        observedAt: NOW,
        recordedAt: NOW,
        lat: 10,
        lon: 76,
      },
    ]);
    const after = await store.loadSnapshot();
    expect(after.holdings.every((h) => !h.reserved)).toBe(true);
    expect(after.shipments[0].qualityHold).toBe(true);
    expect(after.plans.some((p) => p.status === 'superseded')).toBe(true);
    expect(after.claims.every((c) => c.status === 'released')).toBe(true);
  });
});
