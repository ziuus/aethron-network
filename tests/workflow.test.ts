import { expect, it } from 'vitest';
import { demoSnapshot } from '@sc/domain';
import type { NetworkSnapshot } from '@sc/contracts';
import { MemoryStore } from '../apps/api/src/memory-store';
import { buildServer } from '../apps/api/src/server';
import { buildBff } from '../apps/bff/src/server';
import { HttpApiClient } from '../apps/bff/src/upstream';
import { ResilientCache } from '../apps/bff/src/cache';

it('recovers through both services when Redis is unreachable, rejects replay and resets only the sandbox', async () => {
  const api = buildServer({ store: new MemoryStore(demoSnapshot()) });
  const url = await api.listen({ host: '127.0.0.1', port: 0 });
  const unavailable = async () => {
    throw new Error('offline');
  };
  const cache = new ResilientCache({
    connect: unavailable,
    get: unavailable,
    set: unavailable,
    del: unavailable,
    async *scanIterator() {
      yield [];
    },
  });
  const bff = await buildBff({ api: new HttpApiClient(url), cache });
  try {
    const login = async (name: string) =>
      (
        await bff.app.inject({
          method: 'POST',
          url: '/api/auth/login',
          payload: { email: name + '@sc.local', password: name },
        })
      ).json().token;
    const headers = { authorization: 'Bearer ' + (await login('super')) };
    const post = (url: string) => bff.app.inject({ method: 'POST', url: '/api/' + url, headers });
    const read = async () =>
      (await bff.app.inject({ method: 'GET', url: '/api/dashboard', headers })).json<NetworkSnapshot>();
    expect(
      (
        await bff.app.inject({
          method: 'POST',
          url: '/api/simulator/reset',
          headers: { authorization: 'Bearer ' + (await login('operator')) },
        })
      ).statusCode,
    ).toBe(403);
    expect((await post('simulator/unknown')).statusCode).toBe(400);
    expect((await post('simulator/cold')).statusCode).toBe(200);
    const s = await read();
    expect((await bff.app.inject({ method: 'GET', url: '/api/observations' })).statusCode).toBe(401);
    const observations = await bff.app.inject({ method: 'GET', url: '/api/observations', headers });
    expect(observations.json()).toMatchObject({
      store: 'memory',
      cdc: 'disabled',
      metrics: { sc_telemetry_events_total: 3 },
      cache: 'memory fallback',
    });
    const p = s.plans.find((p) => p.recommended && p.expectedService.some((x) => x.requirementId === 'R-VAX'))!;
    expect(s.shipments[0].qualityHold).toBe(true);
    const act = (name: string) => post('plans/' + p.id + '/' + name);
    expect((await act('dispatch')).statusCode).toBe(409);
    for (const step of ['reserve', 'authorize', 'dispatch', 'execute']) expect((await act(step)).statusCode).toBe(200);
    expect((await act('execute')).statusCode).toBe(409);
    expect((await read()).outlook?.['R-VAX'].gapAtDeadline).toBe(72);
    expect((await post('simulator/reset')).statusCode).toBe(200);
    expect((await read()).plans).toHaveLength(0);
  } finally {
    await bff.close();
    await api.close();
  }
});
