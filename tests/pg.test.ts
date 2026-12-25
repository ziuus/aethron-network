import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import EmbeddedPostgres from 'embedded-postgres';
import type { FastifyInstance } from 'fastify';
import { demoSnapshot, runCycle, stableHash } from '@sc/domain';
import { createPgStore, type PgStore } from '../apps/api/src/pg-store';
import { buildServer } from '../apps/api/src/server';
import { H, receiptSeed, testBatch, testRequirement } from './fixtures';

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

  it('receives against verified time, preserves early stock, rejects expired/restricted cargo', async () => {
    const headers = { 'x-actor-id': 'fixture-warehouse', 'x-actor-role': 'buyer' };
    const receive = () => app.inject({ method: 'POST', url: '/api/v1/shipments/receipt-fixture/receive', headers });
    await store.sandbox('reset', receiptSeed(H(15), H(6), H(14)));
    expect((await receive()).statusCode).toBe(200);
    let s = await store.loadSnapshot();
    expect(s.requirements[0]).toMatchObject({ servedQty: 0, lateServedQty: 100, historicalMissQty: 100, backlogQty: 0 });
    expect(s.shipments[0].cargo[0].verifiedQty).toBe(100);
    expect(s.shipments[0].arrivedAt).toBe(H(7));
    expect((await receive()).statusCode).toBe(409);

    await store.sandbox('reset', receiptSeed(H(8), H(9), H(14)));
    const early = await receive();
    expect(early.statusCode).toBe(200);
    expect(early.json()).toMatchObject({ verifiedQty: 100, requirementUpdates: 0 });
    s = await store.loadSnapshot();
    expect(s.requirements[0]).toMatchObject({ servedQty: 0, lateServedQty: 0, status: 'open' });
    expect(s.shipments[0].cargo[0].verifiedQty).toBe(100);
    expect(s.holdings).toMatchObject([{ batchId: 'b1', locationId: 'B', onHand: 100 }]);
    expect((await receive()).statusCode).toBe(409);
    expect((await store.loadSnapshot()).holdings[0].onHand).toBe(100);

    const partial = receiptSeed(H(8), H(6), H(14));
    partial.requirements[0].qtyRequested = 60;
    partial.requirements.push(testRequirement({ id: 'future', earliestAt: H(9), latestAt: H(15), qtyRequested: 40 }));
    await store.sandbox('reset', partial);
    expect((await receive()).json()).toMatchObject({ verifiedQty: 100, requirementUpdates: 1 });
    s = await store.loadSnapshot();
    expect(s.requirements.find((r) => r.id === 'R1')?.servedQty).toBe(60);
    expect(s.requirements.find((r) => r.id === 'future')?.servedQty).toBe(0);
    expect(s.holdings).toMatchObject([{ batchId: 'b1', locationId: 'B', onHand: 40 }]);

    await store.sandbox('reset', receiptSeed(H(14), H(6), H(14)));
    expect((await receive()).statusCode).toBe(200);
    expect((await store.loadSnapshot()).requirements[0]).toMatchObject({ servedQty: 100, lateServedQty: 0 });

    for (const batch of [
      testBatch({ id: 'b1', expiresAt: H(8) }),
      testBatch({ id: 'b1', state: 'quarantined' }),
    ]) {
      const seed = receiptSeed(H(8), H(6), H(14));
      seed.batches = [batch];
      await store.sandbox('reset', seed);
      const before = await store.loadSnapshot();
      expect((await receive()).statusCode).toBe(409);
      expect(await store.loadSnapshot()).toEqual(before);
    }
  });
  it('links driver transitions into the persistent audit chain without recording rejected attempts as success', async () => {
    const seed = receiptSeed(H(8), H(6), H(14));
    seed.shipments[0] = { ...seed.shipments[0], status: 'planned', arrivedAt: undefined };
    await store.sandbox('reset', seed);
    const admin = { 'x-actor-id': 'fixture-supervisor', 'x-actor-role': 'supervisor' };
    const driver = { 'x-actor-id': 'Dana', 'x-actor-role': 'driver' };
    const log = async () => (await app.inject({ method: 'GET', url: '/api/v1/audit', headers: admin })).json().entries;
    const transition = (action: string, headers = driver) => app.inject({
      method: 'POST', url: '/api/v1/delivery/status', headers,
      payload: { shipmentId: 'receipt-fixture', action, note: 'synthetic fixture' },
    });
    expect((await app.inject({ method: 'POST', url: '/api/v1/cycle', headers: admin })).statusCode).toBe(200);
    const before = await log();
    expect((await transition('start_trip', { ...driver, 'x-actor-id': 'other-driver' })).statusCode).toBe(404);
    expect(await log()).toEqual(before);
    expect((await transition('start_trip')).statusCode).toBe(200);
    expect((await transition('start_trip')).statusCode).toBe(409);
    expect((await transition('mark_arrived')).statusCode).toBe(200);
    expect((await transition('mark_arrived')).statusCode).toBe(409);
    const after = await log();
    const priorIndex = after.findIndex((item: { hash: string }) => item.hash === before[0].hash);
    expect(priorIndex).toBeGreaterThanOrEqual(2);
    const entries = after.slice(0, priorIndex);
    const transitions = entries.filter((item: { action: string }) => item.action.startsWith('driver.'));
    expect(transitions.map((item: { action: string }) => item.action)).toEqual(['driver.arrived', 'driver.started']);
    for (let i = 0; i < entries.length; i++) {
      const { hash, ...body } = entries[i];
      expect(body.prevHash).toBe(after[i + 1].hash);
      expect(stableHash(body)).toBe(hash);
    }
    expect(transitions.every((item: { at: string }) => item.at === H(8))).toBe(true);
  });

});
