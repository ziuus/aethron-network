import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { demoSnapshot } from '@sc/domain';
import { MemoryStore } from '../apps/api/src/memory-store';
import { buildServer } from '../apps/api/src/server';

const dispatcher = { 'x-actor-id': 'dana', 'x-actor-role': 'dispatcher' };
const supervisor = { 'x-actor-id': 'sam', 'x-actor-role': 'supervisor' };
const observer = { 'x-actor-id': 'nia', 'x-actor-role': 'demand_owner' };

describe('authoritative API', () => {
  let app: FastifyInstance;
  let store: MemoryStore;

  beforeAll(async () => {
    store = new MemoryStore(demoSnapshot());
    app = buildServer({ store });
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
    await store.close();
  });

  it('serves health and a versioned dashboard snapshot', async () => {
    const health = await app.inject({ method: 'GET', url: '/health' });
    expect(health.statusCode).toBe(200);
    expect(health.json().status).toBe('ok');
    const snapshot = await app.inject({ method: 'GET', url: '/api/v1/snapshot' });
    expect(snapshot.statusCode).toBe(200);
    const body = snapshot.json();
    expect(body.version).toBeGreaterThanOrEqual(1);
    expect(body.eventCursor).toBeTruthy();
    expect(body.kpis.openRequirements).toBeGreaterThan(0);
  });

  it('refuses a cycle without the replan permission', async () => {
    const response = await app.inject({ method: 'POST', url: '/api/v1/cycle', headers: observer });
    expect(response.statusCode).toBe(403);
  });

  it('runs a deterministic cycle and persists validated plans', async () => {
    const response = await app.inject({ method: 'POST', url: '/api/v1/cycle', headers: dispatcher });
    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.incidents.length).toBeGreaterThan(0);
    expect(body.selected.length).toBeGreaterThan(0);
    expect(body.plans).toBeGreaterThan(0);
  });

  it('refuses to dispatch before validation, reservation and authorization', async () => {
    const snapshot = (await app.inject({ method: 'GET', url: '/api/v1/snapshot' })).json();
    const plan = snapshot.plans.find((p: { status: string }) => p.status === 'proposed' || p.status === 'validated');
    expect(plan).toBeDefined();
    const response = await app.inject({ method: 'POST', url: `/api/v1/plans/${plan.id}/dispatch`, headers: dispatcher });
    expect(response.statusCode).toBe(409);
    expect(response.json().intents).toEqual([]);
  });

  it('moves one plan through validate → reserve → authorize → dispatch → execute', async () => {
    const before = (await app.inject({ method: 'GET', url: '/api/v1/snapshot' })).json();
    const plan = before.plans.find((p: { expectedService: unknown[] }) => p.expectedService.length > 0);
    expect(plan).toBeDefined();

    const validated = await app.inject({ method: 'POST', url: `/api/v1/plans/${plan.id}/validate`, headers: dispatcher });
    expect(validated.statusCode).toBe(200);
    expect(validated.json().validation.passed).toBe(true);

    const reserved = await app.inject({ method: 'POST', url: `/api/v1/plans/${plan.id}/reserve`, headers: dispatcher });
    expect(reserved.statusCode).toBe(200);
    expect(reserved.json().reservation.status).toBe('reserved');

    const authorized = await app.inject({ method: 'POST', url: `/api/v1/plans/${plan.id}/authorize`, headers: supervisor });
    expect(authorized.statusCode).toBe(200);
    expect(authorized.json().authorization.decision).toBe('authorized');

    const dispatched = await app.inject({ method: 'POST', url: `/api/v1/plans/${plan.id}/dispatch`, headers: dispatcher });
    expect(dispatched.statusCode).toBe(200);
    expect(dispatched.json().intents.length).toBeGreaterThan(0);

    const executed = await app.inject({
      method: 'POST',
      url: `/api/v1/plans/${plan.id}/execute`,
      headers: dispatcher,
      payload: {},
    });
    expect(executed.statusCode).toBe(200);
    expect(executed.json().reports.length).toBeGreaterThan(0);

    const after = (await app.inject({ method: 'GET', url: '/api/v1/snapshot' })).json();
    for (const holding of after.holdings) {
      expect(holding.reserved + holding.encumbered + holding.unavailable).toBeLessThanOrEqual(holding.onHand);
    }
    const replayed = await app.inject({ method: 'POST', url: `/api/v1/plans/${plan.id}/execute`, headers: dispatcher, payload: {} });
    expect(replayed.statusCode).toBe(409);
  });

  it('deduplicates telemetry and raises a cold-chain incident', async () => {
    const event = {
      eventId: 'tel-test-1',
      source: 'device',
      shipmentId: 'SH-1',
      observedAt: '2026-11-12T08:05:00.000Z',
      recordedAt: '2026-11-12T08:05:01.000Z',
      tempC: 9.2,
      lat: 10.53,
      lon: 76.22,
      seq: 10,
    };
    const first = await app.inject({ method: 'POST', url: '/api/v1/telemetry', payload: event });
    expect(first.statusCode).toBe(200);
    expect(first.json().accepted).toBe(1);
    const second = await app.inject({ method: 'POST', url: '/api/v1/telemetry', payload: event });
    expect(second.json().duplicates).toBe(1);
    expect(first.json().incidentIds.length).toBeGreaterThan(0);

    const incidentId = first.json().incidentIds[0];
    const ack = await app.inject({ method: 'POST', url: `/api/v1/incidents/${incidentId}/ack`, headers: observer });
    expect(ack.statusCode).toBe(200);
  });

  it('exposes Prometheus metrics', async () => {
    const response = await app.inject({ method: 'GET', url: '/metrics' });
    expect(response.statusCode).toBe(200);
    expect(response.body).toContain('sc_snapshot_version');
  });
});
