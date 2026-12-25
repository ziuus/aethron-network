import { expect, it } from 'vitest';
import type { NetworkSnapshot } from '@sc/contracts';
import { MemoryStore } from '../apps/api/src/memory-store';
import { buildServer } from '../apps/api/src/server';
import { H, testBatch, testRequirement, receiptSeed } from './fixtures';

const warehouse = { 'x-actor-id': 'fixture-warehouse', 'x-actor-role': 'buyer' };
async function withReceipt(seed: NetworkSnapshot, check: (store: MemoryStore, receive: () => Promise<{statusCode:number;json:()=>unknown}>) => Promise<void>) {
  const store = new MemoryStore(seed);
  const app = buildServer({ store });
  try {
    await app.ready();
    const receive = () => app.inject({ method: 'POST', url: '/api/v1/shipments/receipt-fixture/receive', headers: warehouse });
    await check(store, receive);
  } finally {
    await app.close();
    await store.close();
  }
}

it('warehouse receipt uses verification time, not earlier driver arrival, for service credit', async () => {
  // Driver arrival H7 precedes receipt H15 and original deadline H14.
  // No credit is permitted until the warehouse verifies eligible cargo.
  await withReceipt(receiptSeed(H(15), H(6), H(14)), async (store, receive) => {
    expect((await receive()).statusCode).toBe(200);
    const s = await store.loadSnapshot();
    expect(s.requirements[0]).toMatchObject({
      servedQty: 0, lateServedQty: 100, historicalMissQty: 100, backlogQty: 0,
    });
    expect(s.shipments[0].cargo[0].verifiedQty).toBe(100);
    expect(s.shipments[0].arrivedAt).toBe(H(7));
    expect((await receive()).statusCode).toBe(409);
    expect((await store.loadSnapshot()).requirements[0].lateServedQty).toBe(100);
  });
});

it('early warehouse receipt preserves all uncredited units in destination stock', async () => {
  await withReceipt(receiptSeed(H(8), H(9), H(14)), async (store, receive) => {
    const result = await receive();
    expect(result.statusCode).toBe(200);
    expect(result.json()).toMatchObject({ verifiedQty: 100, requirementUpdates: 0 });
    const s = await store.loadSnapshot();
    expect(s.requirements[0]).toMatchObject({ servedQty: 0, lateServedQty: 0, status: 'open' });
    expect(s.shipments[0].cargo[0].verifiedQty).toBe(100);
    expect(s.holdings).toMatchObject([{ batchId: 'b1', locationId: 'B', onHand: 100, reserved: 0 }]);
    expect((await receive()).statusCode).toBe(409);
    expect((await store.loadSnapshot()).holdings[0].onHand).toBe(100);
  });
});

it('credits only qualifying demand and conserves the partial remainder as physical stock', async () => {
  const seed = receiptSeed(H(8), H(6), H(14));
  seed.requirements[0].qtyRequested = 60;
  // A future demand must not consume the remaining 40 before its window.
  seed.requirements.push(testRequirement({ id: 'future', earliestAt: H(9), latestAt: H(15), qtyRequested: 40 }));
  await withReceipt(seed, async (store, receive) => {
    expect((await receive()).json()).toMatchObject({ verifiedQty: 100, requirementUpdates: 1 });
    const s = await store.loadSnapshot();
    expect(s.requirements.find((r) => r.id === 'R1')?.servedQty).toBe(60);
    expect(s.requirements.find((r) => r.id === 'future')?.servedQty).toBe(0);
    expect(s.holdings).toMatchObject([{ batchId: 'b1', locationId: 'B', onHand: 40 }]);
    expect((await receive()).statusCode).toBe(409);
    expect((await store.loadSnapshot()).holdings[0].onHand).toBe(40);
  });
});

it('receipt at the inclusive deadline is eligible, but expired/restricted batches cannot be verified', async () => {
  await withReceipt(receiptSeed(H(14), H(6), H(14)), async (store, receive) => {
    expect((await receive()).statusCode).toBe(200);
    expect((await store.loadSnapshot()).requirements[0]).toMatchObject({ servedQty: 100, lateServedQty: 0 });
  });
  for (const batch of [
    testBatch({ id: 'b1', expiresAt: H(8) }),
    testBatch({ id: 'b1', state: 'quarantined' }),
  ]) {
    const seed = receiptSeed(H(8), H(6), H(14));
    seed.batches = [batch];
    await withReceipt(seed, async (store, receive) => {
      const before = await store.loadSnapshot();
      expect((await receive()).statusCode).toBe(409);
      expect(await store.loadSnapshot()).toEqual(before);
    });
  }
});
