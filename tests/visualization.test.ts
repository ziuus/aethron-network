import { expect, it } from 'vitest';
import { demoSnapshot } from '@sc/domain';
import { trail, stock, allocation } from '../packages/ui/src/visual';
it('plots recorded positions in longitude first order and omits missing coordinates', () => {
  const s = demoSnapshot();
  s.readings = {
    'SH-1': [
      { observedAt: s.now, tempC: 4 },
      { observedAt: s.now, tempC: 5, lon: 76, lat: 10 },
    ],
  };
  expect(trail(s, 'SH-1')).toEqual([{ xy: [76, 10], at: s.now, temp: 5 }]);
});
it('reconciles free, reserved, committed and blocked quantities', () => {
  const s = structuredClone(demoSnapshot());
  Object.assign(s.holdings[0], { onHand: 100, encumbered: 20, reserved: 15, unavailable: 5 });
  expect(stock(s)[0]).toMatchObject({ free: 60, blocked: 5 });
  s.batches[0].state = 'quality_hold';
  expect(stock(s)[0]).toMatchObject({ free: 0, blocked: 65 });
});
it('separates hypothetical service from a partial receipt', () => {
  const r = { ...demoSnapshot().requirements[0], servedQty: 48, qtyRequested: 120 };
  expect(allocation(r)).toEqual({ verified: 48, outstanding: 72, proposed: 0, uncovered: 72 });
});
import { parseRoad, routeUrl } from '../apps/web/remotes/control-room/src/routing';
it('keeps OSRM behind an explicit same-origin proxy and rejects unusable geometry', () => {
  const a: [number, number] = [76, 10],
    b: [number, number] = [77, 10];
  expect(() => routeUrl('https://third.invalid', 'https://local.test', a, b)).toThrow();
  expect(routeUrl('/routing', 'https://local.test', a, b)).toContain('/routing/route/v1/driving/76,10;77,10');
  expect(() => parseRoad({ routes: [] })).toThrow();
  expect(parseRoad({ routes: [{ distance: 15200, duration: 601, geometry: { coordinates: [a, b] } }] })).toMatchObject({
    km: 15.2,
    minutes: 11,
  });
});

import { nextPlanAction, recommended } from '../packages/ui/src/visual';
import { runCycle } from '@sc/domain';
import { testSnapshot, testRequirement, testHolding, testBatch } from './fixtures';
it('shows only current validated plans and permitted actions', () => {
  const s = testSnapshot({
    requirements: [testRequirement({ id: 'R1', qtyRequested: 60 })],
    batches: [testBatch({ id: 'b1', qty: 100 })],
    holdings: [testHolding({ batchId: 'b1', locationId: 'A', onHand: 100 })],
  });
  const plan = { ...runCycle(s).selected[0], recommended: true, status: 'validated' as const };
  expect(recommended(plan, s.version)).toBe(true);
  expect(recommended(plan, s.version + 1)).toBe(false);
  expect(nextPlanAction(plan, s.version, ['plan:authorize'])).toBe('reserve');
  expect(nextPlanAction(plan, s.version, ['read'])).toBeUndefined();
  expect(nextPlanAction(plan, s.version + 1, ['plan:authorize'])).toBeUndefined();
  for (const status of ['failed', 'withheld', 'verified', 'superseded'] as const) {
    expect(recommended({ ...plan, status }, s.version)).toBe(false);
    expect(nextPlanAction({ ...plan, status }, s.version, ['plan:authorize', 'plan:execute'])).toBeUndefined();
  }
});
