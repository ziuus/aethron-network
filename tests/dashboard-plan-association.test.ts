import { expect, it } from 'vitest';
import type { DashboardSnapshot, NetworkSnapshot, RecoveryPlan } from '@sc/contracts';
import { runCycle } from '@sc/domain';
import { MemoryStore } from '../apps/api/src/memory-store';
import { buildServer } from '../apps/api/src/server';
import { testSnapshot, testRequirement, testHolding, testBatch } from './fixtures';

const dispatcher = { 'x-actor-id': 'fixture-dispatcher', 'x-actor-role': 'dispatcher' };
const supervisor = { 'x-actor-id': 'fixture-supervisor', 'x-actor-role': 'supervisor' };
const incidentId = 'inc:stock:R1';
const demandFixture = () =>
  testSnapshot({
    requirements: [testRequirement({ id: 'R1', qtyRequested: 60 })],
    batches: [testBatch({ id: 'b1', qty: 100 })],
    holdings: [testHolding({ batchId: 'b1', locationId: 'A', onHand: 100 })],
  });

async function withDashboard(
  seed: NetworkSnapshot,
  check: (app: ReturnType<typeof buildServer>, store: MemoryStore) => Promise<void>,
) {
  const store = new MemoryStore(seed);
  const app = buildServer({ store });
  try {
    await app.ready();
    await check(app, store);
  } finally {
    await app.close();
    await store.close();
  }
}

async function dashboard(app: ReturnType<typeof buildServer>): Promise<DashboardSnapshot> {
  const response = await app.inject({ method: 'GET', url: '/api/v1/snapshot' });
  expect(response.statusCode).toBe(200);
  return response.json();
}

it('links the current recovery recommendation after successive actual simulation revisions', async () => {
  await withDashboard(demandFixture(), async (app, store) => {
    expect((await app.inject({ method: 'POST', url: '/api/v1/cycle', headers: dispatcher })).statusCode).toBe(200);
    const first = await dashboard(app);
    const initial = first.plans.find((p) => p.incidentId === incidentId && p.recommended);
    expect(initial).toBeDefined();
    expect(first.alerts.find((a) => a.incidentId === incidentId)?.planId).toBe(initial?.id);
    for (let step = 1; step <= 2; step++) {
      expect((await app.inject({ method: 'POST', url: '/api/v1/simulator/advance', headers: supervisor })).statusCode).toBe(200);
      const before = await store.loadSnapshot();
      const current = await dashboard(app);
      expect(current.version).toBe(first.version + step);
      const recommendation = current.plans.find((p) => p.incidentId === incidentId && p.snapshotVersion === current.version && p.recommended);
      expect(recommendation).toBeDefined();
      expect(current.plans.find((p) => p.id === initial?.id)).toMatchObject({ status: 'validated', snapshotVersion: first.version });
      expect(current.alerts.find((a) => a.incidentId === incidentId)?.planId).toBe(recommendation?.id);
      expect(await store.loadSnapshot()).toEqual(before);
    }
  });
});

it('prefers a valid current recommendation and never associates an obsolete or ineligible plan', async () => {
  const seed = demandFixture();
  const cycle = runCycle(seed);
  const selected = cycle.selected.find((p) => p.incidentId === incidentId)!;
  expect(selected.validation?.passed).toBe(true);
  seed.version++;
  seed.incidents = cycle.incidents;
  const valid = (id: string, overrides: Partial<RecoveryPlan> = {}): RecoveryPlan => ({
    ...structuredClone(selected), id, snapshotVersion: seed.version, recommended: true, ...overrides,
  });
  const draft = runCycle({ ...seed, holdings: [] }).plans.find((p) => p.actions.some((a) => a.kind === 'acquire'));
  expect(draft).toBeDefined();
  const unavailable = [
    valid('stale', { snapshotVersion: seed.version - 1 }),
    valid('stale-dispatched', { snapshotVersion: seed.version - 1, status: 'dispatched' }),
    valid('failed', { status: 'failed' }),
    valid('unvalidated', { validation: undefined }),
    valid('failed-validation', { validation: { ...selected.validation!, passed: false } }),
    valid('contradictory-gate', { validation: { ...selected.validation!, gates: [{ ...selected.validation!.gates[0], passed: false }] } }),
    valid('draft', { actions: draft!.actions }),
    valid('already-reported', { status: 'dispatched', reports: [{
      actionId: selected.actions[0].id, planId: 'already-reported', outcome: 'failed',
      deliveredQty: 0, verifiedQty: 0, missedQty: 60, at: seed.now, evidenceIds: [], note: 'fictional failed report',
    }] }),
  ];
  const alternative = valid('current-alternative', { recommended: false });
  for (const [plans, expected] of [
    [[...unavailable, alternative, valid('current-recommended')], 'current-recommended'],
    [[...unavailable, alternative], 'current-alternative'],
    [unavailable, undefined],
  ] as const) {
    await withDashboard({ ...seed, plans: [...plans] }, async (app, store) => {
      const before = await store.loadSnapshot();
      const response = await dashboard(app);
      const alert = response.alerts.find((a) => a.incidentId === incidentId);
      expect(alert).toBeDefined();
      expect(alert?.planId).toBe(expected);
      expect(response.plans.map((p) => p.id)).toEqual(plans.map((p) => p.id));
      expect(await store.loadSnapshot()).toEqual(before);
    });
  }
});
