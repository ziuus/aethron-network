import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { demoSnapshot } from '@sc/domain';
import type { NetworkSnapshot } from '@sc/contracts';
import { buildBff, type Bff } from '../apps/bff/src/server';
import type { ApiClient } from '../apps/bff/src/upstream';
import type { EventPublisher, PushedEvent } from '../apps/bff/src/events';
import { MemoryCache } from '../apps/bff/src/cache';

class FakePublisher implements EventPublisher {
  readonly kind = 'fake';
  handler?: (event: PushedEvent) => void;
  async start(handler: (event: PushedEvent) => void) {
    this.handler = handler;
  }
  async stop() {}
  emit(event: PushedEvent) {
    this.handler?.(event);
  }
}

const calls: string[] = [];
const api: ApiClient = {
  async scenario() {
    return {};
  },
  async audit() {
    return { entries: [] };
  },
  async snapshot() {
    calls.push('snapshot');
    return demoSnapshot() as NetworkSnapshot;
  },
  async cycle() {
    calls.push('cycle');
    return { selected: [] };
  },
  async validate() {
    calls.push('validate');
    return { validation: { passed: true } };
  },
  async reserve() {
    calls.push('reserve');
    return { reservation: { status: 'reserved' } };
  },
  async authorize() {
    calls.push('authorize');
    return { authorization: { decision: 'authorized' } };
  },
  async dispatch() {
    calls.push('dispatch');
    return { intents: [] };
  },
  async execute() {
    calls.push('execute');
    return { reports: [] };
  },
  async acknowledge() {
    calls.push('ack');
    return { acknowledged: true };
  },
  async telemetry() {
    return {};
  },
};

describe('BFF', () => {
  let bff: Bff;
  let base: string;
  let token: string;
  const publisher = new FakePublisher();
  const cache = new MemoryCache();

  beforeAll(async () => {
    bff = await buildBff({ api, cache, events: publisher, secret: 'test-secret' });
    await bff.app.listen({ port: 0, host: '127.0.0.1' });
    const address = bff.app.server.address();
    if (!address || typeof address === 'string') throw new Error('no address');
    base = `http://127.0.0.1:${address.port}`;
    const login = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'dispatch@sc.local', password: 'dispatch' }),
    });
    token = ((await login.json()) as { token: string }).token;
  });

  afterAll(async () => {
    await bff.close();
  });

  it('requires a JWT', async () => {
    const response = await fetch(`${base}/api/dashboard`);
    expect(response.status).toBe(401);
  });

  it('issues a token and caches versioned snapshots', async () => {
    const headers = { authorization: `Bearer ${token}` };
    const first = await fetch(`${base}/api/dashboard`, { headers });
    expect(first.status).toBe(200);
    expect(first.headers.get('x-cache')).toBe('MISS');
    const second = await fetch(`${base}/api/dashboard`, { headers });
    expect(second.headers.get('x-cache')).toBe('HIT');
    expect(calls.filter((c) => c === 'snapshot')).toHaveLength(1);
  });

  it('enforces role permissions before calling upstream', async () => {
    const quality = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'quality@sc.local', password: 'quality' }),
    });
    const qualityToken = ((await quality.json()) as { token: string }).token;
    const denied = await fetch(`${base}/api/plans/p1/execute`, {
      method: 'POST',
      headers: { authorization: `Bearer ${qualityToken}` },
    });
    expect(denied.status).toBe(403);
    expect(calls).not.toContain('execute');
    const allowed = await fetch(`${base}/api/plans/p1/authorize`, {
      method: 'POST',
      headers: { authorization: `Bearer ${qualityToken}` },
    });
    expect(allowed.status).toBe(200);
    expect(calls).toContain('authorize');
  });

  it('pushes Debezium-shaped events to authenticated sockets', async () => {
    const socket = new WebSocket(`${base.replace('http', 'ws')}/ws?token=${token}`);
    const messages: PushedEvent[] = [];
    await new Promise<void>((resolve, reject) => {
      socket.on('message', (data) => {
        const event = JSON.parse(data.toString()) as PushedEvent;
        messages.push(event);
        if (event.type === 'plan.proposed') resolve();
      });
      socket.on('error', reject);
      socket.on('open', () => publisher.emit({ type: 'plan.proposed', version: 17, payload: { id: 'p1' } }));
      setTimeout(() => reject(new Error('no websocket push')), 2000);
    });
    expect(messages.some((m) => m.type === 'hello')).toBe(true);
    expect(messages.find((m) => m.type === 'plan.proposed')?.version).toBe(17);
    socket.close();
  });
});
