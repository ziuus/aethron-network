import { expect, it } from 'vitest';
import { demoSnapshot } from '@sc/domain';
import { MemoryStore } from '../apps/api/src/memory-store';
import { buildServer } from '../apps/api/src/server';
import { buildBff } from '../apps/bff/src/server';
import { userStore } from '../apps/bff/src/auth';
import { HttpApiClient } from '../apps/bff/src/upstream';

it('keeps demo credentials out of production and derives permissions from the configured role', () => {
  expect(userStore({ NODE_ENV: 'production' })).toEqual([]);
  const users = userStore({
    BFF_USERS: JSON.stringify([{ id: 'u2', role: 'driver', permissions: ['read', 'admin'] }]),
  });
  expect(users[0].permissions).toEqual(['delivery:own']);
});

it('scopes driver reads, reports and network access through the BFF and API', async () => {
  const seed = structuredClone(demoSnapshot());
  seed.shipments.push({ ...seed.shipments[0], id: 'SH-2', driver: 'other' });
  const store = new MemoryStore(seed);
  const api = buildServer({ store });
  const url = await api.listen({ host: '127.0.0.1', port: 0 });
  const bff = await buildBff({ api: new HttpApiClient(url) });
  const app = bff.app;
  try {
    const login = async (name: string) =>
      (
        await app.inject({
          method: 'POST',
          url: '/api/auth/login',
          payload: { email: name + '@sc.local', password: name },
        })
      ).json().token;
    const token = await login('driver');
    const headers = { authorization: 'Bearer ' + token, 'x-actor-id': 'other', 'x-actor-role': 'supervisor' };
    const own = await app.inject({ url: '/api/delivery', headers });
    expect(own.statusCode).toBe(200);
    expect(own.headers['cache-control']).toContain('no-store');
    expect(own.json().deliveries).toMatchObject([{ id: 'SH-1' }]);
    expect(own.body).not.toContain('SH-2');
    expect(own.json()).not.toHaveProperty('holdings');
    for (const path of [
      'dashboard',
      'observations',
      'shipments',
      'inventory',
      'audit',
      'requirements',
      'alerts',
      'plans',
      'shipments/SH-1/telemetry',
    ]) {
      expect((await app.inject({ url: '/api/' + path, headers })).statusCode, path).toBe(403);
    }
    for (const path of ['plans/p/authorize', 'plans/p/execute', 'plans/p/reserve', 'plans/p/replan', 'alerts/a/ack']) {
      expect((await app.inject({ url: '/api/' + path, headers, method: 'POST' })).statusCode, path).toBe(403);
    }
    const ws = await app.injectWS('/ws?token=' + token);
    expect(await new Promise((resolve) => ws.once('close', resolve))).toBe(4403);
    const post = (shipmentId: string, issue: string) =>
      app.inject({ method: 'POST', url: '/api/delivery/issues', headers, payload: { shipmentId, issue } });
    expect((await post('SH-2', 'Delay')).statusCode).toBe(404);
    expect((await post('SH-1', 'Delivered')).statusCode).toBe(400);
    expect((await post('SH-1', 'Delay')).statusCode).toBe(200);
    expect(await store.loadSnapshot()).toEqual(seed);
    const supervisor = { authorization: 'Bearer ' + (await login('super')) };
    expect((await app.inject({ url: '/api/delivery', headers: supervisor })).statusCode).toBe(403);
    expect((await app.inject({ url: '/api/audit', headers: supervisor })).json().entries).toMatchObject([
      { actor: 'Asha', action: 'driver.issue', subject: 'SH-1', detail: { issue: 'Delay' } },
    ]);
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/api/plans/p/execute',
          headers: { authorization: 'Bearer ' + (await login('buyer')) },
        })
      ).statusCode,
    ).toBe(403);
    expect(
      (await api.inject({ url: '/api/v1/delivery', headers: { 'x-actor-id': 'u', 'x-actor-role': 'driver' } })).json()
        .deliveries,
    ).toEqual([]);
    expect(
      (await api.inject({ url: '/api/v1/audit', headers: { 'x-actor-id': 'u', 'x-actor-role': 'driver' } })).statusCode,
    ).toBe(403);
  } finally {
    await bff.close();
    await api.close();
  }
});

it('permits dispatcher execution only after approval and keeps warehouse staff out of dispatch', async () => {
  const api = buildServer({ store: new MemoryStore(demoSnapshot()) });
  const url = await api.listen({ host: '127.0.0.1', port: 0 });
  const bff = await buildBff({ api: new HttpApiClient(url) });
  const app = bff.app;
  try {
    const as = async (account: string) => {
      const response = await app.inject({
        method: 'POST',
        url: '/api/auth/login',
        payload: { email: account + '@sc.local', password: account },
      });
      return { authorization: 'Bearer ' + response.json().token };
    };
    const supervisor = await as('super');
    const dispatcher = await as('dispatch');
    const warehouse = await as('buyer');
    const post = (url: string, headers: typeof supervisor) => app.inject({ method: 'POST', url, headers });
    expect((await post('/api/simulator/cold', dispatcher)).statusCode).toBe(403);
    expect((await post('/api/simulator/cold', supervisor)).statusCode).toBe(200);
    const snapshot = (await app.inject({ url: '/api/dashboard', headers: dispatcher })).json<
      ReturnType<typeof demoSnapshot>
    >();
    const plan = snapshot.plans.find(
      (p) => p.recommended && p.expectedService.some((x) => x.requirementId === 'R-VAX'),
    )!;
    const path = '/api/plans/' + plan.id + '/';
    expect((await post(path + 'dispatch', dispatcher)).statusCode).toBe(409);
    expect((await post(path + 'reserve', supervisor)).statusCode).toBe(200);
    expect((await post(path + 'authorize', supervisor)).statusCode).toBe(200);
    expect((await post(path + 'dispatch', warehouse)).statusCode).toBe(403);
    expect((await post(path + 'dispatch', dispatcher)).statusCode).toBe(200);
    expect((await post(path + 'execute', dispatcher)).statusCode).toBe(200);
    const result = (await app.inject({ url: '/api/dashboard', headers: warehouse })).json<
      ReturnType<typeof demoSnapshot>
    >();
    expect(result.outlook?.['R-VAX'].gapAtDeadline).toBe(72);
  } finally {
    await bff.close();
    await api.close();
  }
});
