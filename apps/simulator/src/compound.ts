import { demoSnapshot, projectNetwork, runCycle } from '@sc/domain';
import { MemoryStore } from '../../api/src/memory-store.js';

// Isolated simulated network. Times are UTC, quantities are doses.
export function compoundInputs(stage: 'initial' | 'backup' | 'short') {
  const s = structuredClone(demoSnapshot());
  const at = (time: string) => '2026-11-12T' + time + ':00.000Z';
  s.now = at(stage === 'initial' ? '10:30' : '10:45');
  const vaccine = s.batches.find((b) => b.productId === 'vaccine')!;
  const hospital = {
    ...s.requirements[0],
    customer: 'Hospital A',
    qtyRequested: 500,
    servedQty: 100,
    earliestAt: at('10:00'),
    latestAt: at('14:00'),
  };
  s.requirements = [hospital];
  s.batches = [{ ...vaccine, id: 'exposed', qty: 400 }];
  s.holdings = [];
  s.shipments = [
    {
      ...s.shipments[0],
      vehicleId: 'original',
      departAt: at('10:00'),
      etaAt: at('12:00'),
      lastPingAt: at('10:20'),
      cargo: [{ batchId: 'exposed', productId: 'vaccine', qty: 400, verifiedQty: 0 }],
    },
  ];
  const truck = s.resources[0];
  s.resources = [{ ...truck, id: 'original', availableFrom: at('12:30') }];
  for (const [locationId, onHand, local, capacity] of [
    ['HUB-N', 350, 30, 250],
    ['HUB-S', 200, 10, stage === 'initial' ? 150 : 50],
    ['HUB-C', 125, 0, stage === 'short' ? 0 : 100],
  ] as const) {
    const batchId = 'stock-' + locationId;
    s.batches.push({ ...vaccine, id: batchId, locationId, qty: onHand, lot: batchId });
    s.holdings.push({ batchId, locationId, onHand, encumbered: 0, unavailable: 0, reserved: 0 });
    if (local)
      s.requirements.push({
        ...hospital,
        id: 'local-' + locationId,
        customer: locationId,
        locationId,
        servedQty: 0,
        qtyRequested: local,
      });
    if (capacity)
      s.resources.push({ ...truck, locationId, id: locationId + '-' + capacity, capacityKg: capacity, costPerKm: 20 });
  }
  const events = [
    {
      eventId: 'breach',
      shipmentId: 'SH-1',
      observedAt: at('10:30'),
      recordedAt: at('10:30'),
      seq: 1,
      source: 'device' as const,
      lat: 10,
      lon: 76,
      tempC: 11,
    },
  ];
  return {s,events,hospital};
}

export async function compound(stage:'initial'|'backup'|'short'){
  const {s,events,hospital}=compoundInputs(stage);
  const store=new MemoryStore(s);
  await store.ingestTelemetry(events);
  const before = await store.loadSnapshot();
  const cycle = runCycle(before, await store.telemetryHistory());
  await store.saveCycle(cycle);
  const plan = cycle.selected.find((p) => p.actions.length >= 2 && p.actions.every((a) => a.kind === 'reallocate'));
  if (!plan) throw new Error('No admissible transfers: ' + cycle.notes.slice(0, 3).join(', '));
  const actor = { id: 'demo-supervisor', role: 'supervisor' as const, permissions: ['plan:authorize'] };
  const approved = stage !== 'initial';
  if (approved) {
    if (
      (await store.reserve(plan.id, actor)).status !== 'reserved' ||
      (await store.authorize(plan.id, actor)).decision !== 'authorized'
    )
      throw new Error('Blocked');
    if (!(await store.dispatch(plan.id)).length) throw new Error('Dispatch blocked');
    await store.execute(plan.id, {});
  }
  const after = await store.loadSnapshot();
  const projected = projectNetwork(after);
  return {
    stage,
    transfers: plan.actions.filter((a) => a.kind === 'reallocate').map((a) => [a.fromLocationId, a.qty, a.arriveAt]),
    verified: after.requirements[0].servedQty,
    outstanding: projected.byId.get(hospital.id)?.gapAtDeadline ?? 0,
    donorsProtected: after.requirements.slice(1).every((r) => projected.byId.get(r.id)?.feasible),
    held: after.shipments[0].qualityHold,
  };
}
