import { expect, it } from 'vitest';
import { demoSnapshot, detectDelay, detectInvariants, projectNetwork, runCycle, validatePlan } from '@sc/domain';
import { MemoryStore } from '../apps/api/src/memory-store';
import { parseCdcMessage } from '../apps/bff/src/events';

const actor = { id: 'test', role: 'supervisor' as const, permissions: ['plan:authorize'] };
const event = {
  eventId: 'cold1',
  source: 'device' as const,
  shipmentId: 'SH-1',
  observedAt: demoSnapshot().now,
  recordedAt: demoSnapshot().now,
  tempC: 10,
  lat: 10,
  lon: 76,
  seq: 1,
};

it('blocks all held cargo paths, including a split of 120 doses and 60 vials', async () => {
  const store = new MemoryStore(demoSnapshot());
  await store.ingestTelemetry([event]);
  const s = await store.loadSnapshot();
  const split = runCycle(s, await store.telemetryHistory()).plans.find((p) =>
    p.actions.some((a) => a.kind === 'split_combine'),
  )!;
  expect(validatePlan(s, split).gates.find((g) => g.predicate === 'quality.no_hold_bypass')?.passed).toBe(false);
  await store.ingestTelemetry([{ ...event, eventId: 'normal', seq: 2, tempC: 5 }]);
  const later = await store.loadSnapshot();
  expect(later.shipments[0].qualityHold).toBe(true);
  expect(projectNetwork(later).byId.get('R-VAX')?.gapAtDeadline).toBe(120);
  expect((await store.ingestTelemetry([event])).duplicates).toBe(1);
  expect((await store.loadSnapshot()).version).toBe(later.version);
});

it('credits 48 replacement doses once, leaves 12 free and 72 outstanding', async () => {
  const store = new MemoryStore(demoSnapshot());
  await store.ingestTelemetry([event]);
  const cycle = runCycle(await store.loadSnapshot(), await store.telemetryHistory());
  await store.saveCycle(cycle);
  const plan = cycle.selected.find((p) => p.actions.some((a) => a.kind === 'reallocate' && a.batchId === 'B-VAX-C'))!;
  expect((await store.reserve(plan.id, actor)).status).toBe('reserved');
  await store.authorize(plan.id, actor);
  expect((await store.execute(plan.id, {})).reports).toHaveLength(0);
  expect(await store.dispatch(plan.id)).toHaveLength(1);
  expect(await store.dispatch(plan.id)).toHaveLength(0);
  await store.execute(plan.id, {});
  const s = await store.loadSnapshot();
  expect(s.requirements.find((r) => r.id === 'R-VAX')?.servedQty).toBe(48);
  expect(s.holdings.find((h) => h.batchId === 'B-VAX-C')?.onHand).toBe(12);
  expect(projectNetwork(s).byId.get('R-VAX')?.gapAtDeadline).toBe(72);
  expect(detectInvariants(s)).toEqual([]);
});

it('blocks a previously authorized plan after a new cold reading', async () => {
  const store = new MemoryStore(demoSnapshot());
  const cycle = runCycle(await store.loadSnapshot());
  await store.saveCycle(cycle);
  const id = cycle.selected[0].id;
  await store.reserve(id, actor);
  expect((await store.authorize(id, actor)).decision).toBe('authorized');
  await store.ingestTelemetry([{ ...event, tempC: 1 }]);
  expect(await store.dispatch(id)).toEqual([]);
  expect((await store.getPlan(id))?.status).toBe('superseded');
  expect((await store.loadSnapshot()).holdings.every((h) => h.reserved === 0)).toBe(true);
  expect((await store.loadSnapshot()).incidents.some((i) => i.kind === 'cold_excursion')).toBe(true);
});

it('decodes the WAL row sequence and JSONB string without accepting a tombstone', () => {
  const after = {
    id: 42,
    payload: JSON.stringify({ type: 'plan.proposed', version: 1, payload: { selected: ['p'] } }),
  };
  expect(parseCdcMessage(JSON.stringify({ payload: { after } }))).toMatchObject({
    version: 42,
    type: 'plan.proposed',
    payload: { selected: ['p'] },
  });
  expect(parseCdcMessage('{"after":null}')).toBeUndefined();
});

it('rebalances 250 + 150 into 250 + 50 + 100, or leaves a real shortage', async () => {
  const { compound } = await import('../apps/simulator/src/compound');
  const initial = await compound('initial');
  expect(initial.transfers.map((t) => t[1])).toEqual([250, 150]);
  expect(initial.verified).toBe(100);
  const revised = await compound('backup');
  expect(revised.transfers.map((t) => t[1])).toEqual([250, 50, 100]);
  expect(revised).toMatchObject({ verified: 500, outstanding: 0, held: true, donorsProtected: true });
  expect(await compound('short')).toMatchObject({ verified: 400, outstanding: 100, held: true, donorsProtected: true });
});

it('alerts on stationary GPS and explicit delays even when the destination needs nothing', () => {
  const s = structuredClone(demoSnapshot());
  s.requirements = [];
  const samples = [0, 1, 2].map((i) => ({
    ...event,
    seq: i,
    eventId: 'gps' + i,
    observedAt: new Date(Date.parse(s.now) - (2 - i) * 480000).toISOString(),
  }));
  expect(detectDelay(s, new Map([['SH-1', samples]]))[0].evidenceIds).toEqual(['gps0', 'gps1', 'gps2']);
  s.shipments[0].status = 'delayed';
  expect(detectDelay(s)[0].kind).toBe('delay');
});

it('keeps the truck carrying held doses out of replacement service', async () => {
  const store = new MemoryStore(structuredClone(demoSnapshot()));
  await store.ingestTelemetry([event]);
  const s = await store.loadSnapshot();
  const plan = runCycle(s, await store.telemetryHistory()).selected.find((p) => p.actions[0]?.kind === 'reallocate')!;
  const transfer = plan.actions[0];
  if (transfer.kind !== 'reallocate') throw new Error('Expected a transfer');
  expect(transfer.vehicleId).toBe('VEH-4');
  transfer.vehicleId = 'VEH-1';
  expect(validatePlan(s, plan).gates.find((g) => g.predicate.startsWith('reallocate.vehicle_free'))?.passed).toBe(
    false,
  );
});

it('never recommends overlapping alternative transfers together', async () => {
  const store = new MemoryStore(demoSnapshot());
  await store.ingestTelemetry([event]);
  const cycle = runCycle(await store.loadSnapshot(), await store.telemetryHistory());
  const transfers = cycle.selected.flatMap((p) => p.actions).filter((a) => a.kind === 'reallocate');
  expect(transfers.length).toBeGreaterThan(0);
  expect(new Set(transfers.map((a) => a.vehicleId)).size).toBe(transfers.length);
  expect(cycle.selected.filter((p) => p.expectedService.some((s) => s.requirementId === 'R-VAX'))).toHaveLength(1);
});

it('drafts for retail before any incident and skips the nearer hub when its truck is busy', async () => {
  const { replenishmentDrafts } = await import('@sc/domain');
  const s = structuredClone(demoSnapshot());
  expect(s.incidents).toHaveLength(0);
  const east = () => replenishmentDrafts(s).find((d) => d.requirementId === 'R-MILK-E');
  expect(east()).toMatchObject({ source: 'HUB-C', qty: 288 });
  s.resources = s.resources.filter((r) => r.id !== 'VEH-4');
  expect(east()).toMatchObject({
    source: 'HUB-N',
    qty: 176,
    skipped: ['HUB-C · no suitable vehicle', 'HUB-S · no surplus'],
  });
  expect(s.holdings.every((h) => !h.reserved)).toBe(true);
});
