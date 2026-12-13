import { describe, expect, it } from 'vitest';
import type { RecoveryPlan, TelemetrySample } from '@sc/contracts';
import {
  applyService,
  arriveAt,
  authorizePlan,
  buildPlanCandidates,
  buildDispatchSequence,
  detectAll,
  detectColdChain,
  detectStockRisk,
  donorSurplus,
  dispatchGate,
  evaluatePreemption,
  latestStart,
  projectNetwork,
  replenishmentDrafts,
  runCycle,
  simulateReservation,
  stableHash,
  validatePlan,
} from '@sc/domain';
import {
  H,
  testBatch,
  testHolding,
  testIncident,
  testLocation,
  testPolicy,
  testRequirement,
  testShipment,
  testSnapshot,
  testVehicle,
} from './fixtures';

function planFor(snapshot = testSnapshot(), incident = testIncident({ id: 'i1', affectedRequirementIds: ['R1'] })): RecoveryPlan {
  const candidates = buildPlanCandidates({ snapshot, incident, sequence: 1 });
  const withService = candidates.find((p) => p.actions.some((a) => a.kind === 'reallocate') && p.expectedService.length > 0);
  if (!withService) throw new Error('expected a transfer candidate');
  return withService;
}

describe('deadline arithmetic', () => {
  it('latest-start includes prep, load, travel and inspection', () => {
    const r = latestStart(H(14), 45, testPolicy({ loadMinutes: 15, inspectionMinutes: 10, prepMinutes: 5, decisionLeadMinutes: 20 }));
    expect(r.totalMinutes).toBe(75);
    expect(r.latestStartAt).toBe(H(12, 45));
    expect(r.robustStartAt).toBe(H(12, 25));
  });

  it('arrival timing adds loading after departure', () => {
    expect(arriveAt(H(10), 60, testPolicy({ loadMinutes: 15 }))).toBe(H(11, 15));
  });
});

describe('unified feasibility projection', () => {
  const req = testRequirement({ id: 'R1', qtyRequested: 100, latestAt: H(14) });

  it('counts a receipt exactly at the deadline as on time', () => {
    const p = projectNetwork(testSnapshot({ requirements: [req], holdings: [], batches: [] }), [
      { id: 's', requirementId: 'R1', qty: 100, arrivalAt: H(14), qualityOk: true, source: 'supplier', evidenceIds: ['e1'] },
    ]);
    expect(p.byId.get('R1')!.onTimeQty).toBe(100);
    expect(p.byId.get('R1')!.gapAtDeadline).toBe(0);
  });

  it('excludes quality-held supply even if physically present', () => {
    const p = projectNetwork(testSnapshot({ requirements: [req], holdings: [], batches: [] }), [
      { id: 's', requirementId: 'R1', qty: 100, arrivalAt: H(14), qualityOk: false, source: 'supplier', evidenceIds: ['e1'] },
    ]);
    expect(p.byId.get('R1')!.onTimeQty).toBe(0);
    expect(p.byId.get('R1')!.gapAtDeadline).toBe(100);
  });

  it('records one minute late supply as late and shortfall zero', () => {
    const p = projectNetwork(testSnapshot({ requirements: [req], holdings: [], batches: [] }), [
      { id: 's', requirementId: 'R1', qty: 100, arrivalAt: H(14, 1), qualityOk: true, source: 'supplier', evidenceIds: ['e1'] },
    ]);
    expect(p.byId.get('R1')!.onTimeQty).toBe(0);
    expect(p.byId.get('R1')!.lateQty).toBe(100);
    expect(p.byId.get('R1')!.gapAtDeadline).toBe(100);
    expect(p.byId.get('R1')!.shortfall).toBe(0);
  });

  it('hour-9 receipt covers only on-time demand', () => {
    const r = testRequirement({ id: 'R1', qtyRequested: 350, earliestAt: H(0), latestAt: H(9) });
    const p = projectNetwork(
      testSnapshot({ requirements: [r], holdings: [], batches: [] }),
      [
        { id: 'a', requirementId: 'R1', qty: 300, arrivalAt: H(9), qualityOk: true, source: 'inbound', evidenceIds: [] },
        { id: 'b', requirementId: 'R1', qty: 50, arrivalAt: H(10), qualityOk: true, source: 'inbound', evidenceIds: [] },
      ],
    );
    expect(p.byId.get('R1')!.onTimeQty).toBe(300);
    expect(p.byId.get('R1')!.lateQty).toBe(50);
    expect(p.byId.get('R1')!.gapAtDeadline).toBe(50);
    expect(p.byId.get('R1')!.shortfall).toBe(0);
  });

  it('subtracts reserved and encumbered stock', () => {
    const snapshot = testSnapshot({
      requirements: [testRequirement({ id: 'R1', qtyRequested: 100, locationId: 'A' })],
      batches: [testBatch({ id: 'b1', qty: 150 })],
      holdings: [testHolding({ batchId: 'b1', locationId: 'A', onHand: 150, reserved: 100 })],
    });
    const p = projectNetwork(snapshot);
    expect(p.byId.get('R1')!.gapAtDeadline).toBe(50);
  });
});

describe('cold-chain detection', () => {
  it('predicts a breach and never clears an existing hold with a later sample', () => {
    const snapshot = testSnapshot({
      shipments: [testShipment({ id: 'S1', etaAt: H(12) })],
      requirements: [testRequirement({ id: 'R1', latestAt: H(14) })],
      holdings: [],
      batches: [],
    });
    const samples: TelemetrySample[] = [
      { eventId: 't1', shipmentId: 'S1', observedAt: H(8), recordedAt: H(8), tempC: 5, lat: 10, lon: 76, seq: 1, source: 'device' },
      { eventId: 't2', shipmentId: 'S1', observedAt: H(8, 10), recordedAt: H(8, 10), tempC: 6, lat: 10, lon: 76, seq: 2, source: 'device' },
    ];
    const result = detectColdChain(snapshot, new Map([['S1', [...samples]]]));
    const cold = result.find((i) => i.kind === 'cold_excursion');
    expect(cold).toBeDefined();
    expect(cold?.shipmentId).toBe('S1');

    const heldSnapshot = { ...snapshot, incidents: [cold!] };
    const later: TelemetrySample[] = [...samples, { eventId: 't3', shipmentId: 'S1', observedAt: H(8, 20), recordedAt: H(8, 20), tempC: 5, lat: 10, lon: 76, seq: 3, source: 'device' }];
    const second = detectAll(heldSnapshot, new Map([['S1', later]]));
    expect(second.incidents.find((i) => i.id === cold!.id)).toBeUndefined();
    expect(heldSnapshot.incidents.find((i) => i.id === cold!.id)).toBeDefined();
  });
});

describe('decision deadline and draft-only acquisition', () => {
  it('marks acquisition as a blocked draft when lead time misses the deadline', () => {
    const snapshot = testSnapshot({
      requirements: [testRequirement({ id: 'R1', qtyRequested: 40, earliestAt: H(8), latestAt: H(8, 30) })],
      batches: [],
      holdings: [],
    });
    const incident = testIncident({ id: 'i1', affectedRequirementIds: ['R1'], kind: 'stockout_risk' });
    const plans = buildPlanCandidates({ snapshot, incident, sequence: 1 });
    const acquire = plans.find((p) => p.actions.some((a) => a.kind === 'acquire'));
    expect(acquire).toBeDefined();
    expect(acquire!.expectedService).toEqual([]);
    const action = acquire!.actions.find((a) => a.kind === 'acquire');
    expect(action && 'draft' in action ? action.draft : false).toBe(true);
  });
});

describe('donor and preemption rules', () => {
  it('protects local commitments and reserve floor before donating', () => {
    const snapshot = testSnapshot({
      requirements: [testRequirement({ id: 'LOCAL', locationId: 'A', qtyRequested: 60, latestAt: H(14) })],
      holdings: [testHolding({ batchId: 'b1', locationId: 'A', onHand: 100 })],
    });
    expect(donorSurplus(snapshot, 'b1', 'A', 0.3)).toBe(10);
  });

  it('denies preemption without authority or credible evidence', () => {
    const snapshot = testSnapshot({
      requirements: [
        testRequirement({ id: 'EM', priority: 'critical', latestAt: H(12) }),
        testRequirement({ id: 'PR', priority: 'standard', protected: true, latestAt: H(12) }),
      ],
    });
    const input = { emergencyRequirementId: 'EM', protectedRequirementId: 'PR', qty: 20, hasAuthority: false, crediblePolicyEvidence: true };
    expect(evaluatePreemption(snapshot, input).allowed).toBe(false);
    expect(evaluatePreemption(snapshot, { ...input, hasAuthority: true, crediblePolicyEvidence: false }).allowed).toBe(false);
    expect(evaluatePreemption(snapshot, { ...input, hasAuthority: true }).allowed).toBe(true);
  });
});

describe('independent validator mutations', () => {
  const snapshot = testSnapshot({
    requirements: [testRequirement({ id: 'R1', qtyRequested: 60 })],
    batches: [testBatch({ id: 'b1', qty: 100 })],
    holdings: [testHolding({ batchId: 'b1', locationId: 'A', onHand: 100 })],
  });
  const plan = planFor(snapshot);
  const clone = (): RecoveryPlan => JSON.parse(JSON.stringify(plan));

  it('accepts a recomputed valid transfer plan', () => {
    const result = validatePlan(snapshot, plan);
    expect(result.passed).toBe(true);
  });

  it('rejects over-allocation', () => {
    const p = clone();
    (p.actions[0] as any).qty = 999;
    p.expectedService[0].qty = 999;
    const result = validatePlan(snapshot, p);
    expect(result.passed).toBe(false);
  });

  it('rejects unrealistic arrival time', () => {
    const p = clone();
    (p.actions[0] as any).arriveAt = H(6);
    expect(validatePlan(snapshot, p).passed).toBe(false);
  });

  it('rejects stale snapshot version', () => {
    const p = clone();
    p.snapshotVersion = 0;
    expect(validatePlan(snapshot, p).rejectedBy).toContain('snapshot_version_current');
  });

  it('rejects a forged objective tuple', () => {
    const p = clone();
    p.worstObjective = { ...p.worstObjective, unmetDemand: p.worstObjective.unmetDemand - 1 };
    expect(validatePlan(snapshot, p).rejectedBy).toContain('objective.recomputed_matches');
  });

  it('rejects an action with the wrong authority role', () => {
    const p = clone();
    p.actions[0].authorityRole = 'operator';
    expect(validatePlan(snapshot, p).passed).toBe(false);
  });

  it('rejects a forged evidence reference', () => {
    const p = clone();
    p.actions[0].evidenceIds.push('ev:forged');
    expect(validatePlan(snapshot, p).passed).toBe(false);
  });

  it('requires validation, reservation, authorization and a fresh version before dispatch', () => {
    expect(dispatchGate(snapshot, plan).validated).toBe(false);
    expect(buildDispatchSequence(snapshot, plan)).toEqual([]);
  });
});

describe('reservation and authorization', () => {
  const snapshot = testSnapshot({
    requirements: [testRequirement({ id: 'R1', qtyRequested: 60 })],
    batches: [testBatch({ id: 'b1', qty: 100 })],
    holdings: [testHolding({ batchId: 'b1', locationId: 'A', onHand: 100 })],
  });
  const plan = planFor(snapshot);

  it('never grants recovery authority to a driver, even with an incorrect permission claim', () => {
    const actor = { id: 'driver-1', role: 'driver' as const, permissions: ['plan:authorize'] };
    expect(authorizePlan(snapshot, plan, actor)).toMatchObject({
      decision: 'denied',
      scope: [],
      reason: 'drivers cannot authorize recovery',
    });
  });

  it('rejects reservations above available stock', () => {
    const p: RecoveryPlan = JSON.parse(JSON.stringify(plan));
    (p.actions[0] as any).qty = 150;
    p.expectedService[0].qty = 150;
    expect(simulateReservation(snapshot, p).status).toBe('rejected');
  });

  it('authorizes only a validated and reserved plan for the right role', () => {
    const actor = { id: 'd1', role: 'dispatcher' as const, permissions: ['plan:authorize' as const] };
    expect(authorizePlan(snapshot, plan, actor).decision).toBe('denied');
  });
});

describe('service credit is never retroactive', () => {
  it('credits late receipt as historical miss with zero on-time service', () => {
    const req = testRequirement({ id: 'R1', qtyRequested: 20, latestAt: H(12) });
    const r = applyService(req, 20, H(12, 10));
    expect(r.onTime).toBe(0);
    expect(r.late).toBe(20);
    expect(r.missIncrease).toBe(20);
  });
});

describe('determinism', () => {
  const snapshot = testSnapshot({
    requirements: [testRequirement({ id: 'R1', qtyRequested: 60 })],
    batches: [testBatch({ id: 'b1', qty: 100 })],
    holdings: [testHolding({ batchId: 'b1', locationId: 'A', onHand: 100 })],
  });

  it('produces identical selected plans and objectives on replay', () => {
    const a = runCycle(snapshot);
    const b = runCycle(snapshot);
    expect(a.selected.map((p) => p.id)).toEqual(b.selected.map((p) => p.id));
    expect(a.baseline).toEqual(b.baseline);
    expect(a.selected.map((p) => p.worstObjective)).toEqual(b.selected.map((p) => p.worstObjective));
  });

  it('is insensitive to input ordering', () => {
    const shuffled = { ...snapshot, requirements: [...snapshot.requirements].reverse(), batches: [...snapshot.batches].reverse() };
    const a = runCycle(snapshot);
    const b = runCycle(shuffled);
    expect(a.selected[0]?.worstObjective).toEqual(b.selected[0]?.worstObjective);
  });

  it('hash is stable across key order', () => {
    expect(stableHash({ a: 1, b: 2 })).toBe(stableHash({ b: 2, a: 1 }));
  });

  it('reports infeasible demand when no supply exists', () => {
    const empty = testSnapshot({ holdings: [], batches: [], resources: [] });
    const result = runCycle(empty);
    expect(result.baseline.unmetDemand).toBe(100);
    expect(result.incidents.length).toBeGreaterThan(0);
  });

  it('improves a feasible network', () => {
    const result = runCycle(snapshot);
    expect(result.selected.length).toBe(1);
    expect(result.selected[0].worstObjective.unmetDemand).toBeLessThanOrEqual(result.baseline.unmetDemand);
    expect(result.selected[0].validation?.passed).toBe(true);
  });

  it('replenishmentDrafts selects nearest eligible cold_store or farm hub while protecting donor floor', () => {
    const snap = testSnapshot({
      locations: [
        testLocation('HUB-COLD', 10.1, 76.1, { kind: 'cold_store' }),
        testLocation('CLI-DEST', 10.3, 76.3, { kind: 'retail' }),
      ],
      batches: [testBatch({ id: 'b-cold', locationId: 'HUB-COLD', qty: 50 })],
      holdings: [testHolding({ batchId: 'b-cold', locationId: 'HUB-COLD', onHand: 50 })],
      resources: [testVehicle({ id: 'V1', locationId: 'HUB-COLD' })],
      requirements: [
        testRequirement({ id: 'REQ-LOCAL', locationId: 'HUB-COLD', qtyRequested: 10, priority: 'life_safety', protected: true }),
        testRequirement({ id: 'REQ-DEST', locationId: 'CLI-DEST', qtyRequested: 40, priority: 'critical' }),
      ],
    });
    const drafts = replenishmentDrafts(snap);
    const destDraft = drafts.find((d) => d.requirementId === 'REQ-DEST');
    expect(destDraft).toBeDefined();
    expect(destDraft?.source).toBe('HUB-COLD');
    expect(destDraft?.qty).toBe(30); // 50 - 10 local - 10 (20% donor reserve floor) = 30
  });
});

it('keeps separate clinic orders distinct across consecutive low-stock assessments', () => {
  const state = testSnapshot({
    shipments: [], holdings: [],
    requirements: [testRequirement({ id: 'order-A', qtyRequested: 30 })],
  });
  state.incidents = detectStockRisk(state);
  state.requirements.push(testRequirement({ id: 'order-B', qtyRequested: 12 }));
  const next = detectStockRisk(state);
  expect(next.map(i => [i.id, i.affectedRequirementIds])).toEqual([
    ['inc:stock:order-A', ['order-A']],
    ['inc:stock:order-B', ['order-B']],
  ]);
  expect(next.find(i => i.id === 'inc:stock:order-B')?.summary).toContain('12 more');
});
