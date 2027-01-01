import { execFile } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { describe, expect, it, vi } from 'vitest';
import { keralaSimulationSnapshot } from '@sc/domain';
import { MemoryStore } from '../apps/api/src/memory-store.js';
import { buildServer } from '../apps/api/src/server.js';

interface Result {
  code: number;
  stdout: string;
  stderr: string;
}

function runCli(api: string, args: string[] = []): Promise<Result> {
  return new Promise((resolve, reject) => {
    execFile(
      process.execPath,
      ['--import', 'tsx', 'apps/simulator/src/run.ts', '--api', api, ...args],
      {
        // Explicitly do not inherit any operational service credentials.
        env: { API_URL: api, PATH: process.env.PATH ?? '', NODE_ENV: 'test' },
        timeout: 10_000,
      },
      (error, stdout, stderr) => {
        if (error && typeof error.code !== 'number') {
          reject(error);
          return;
        }
        resolve({ code: typeof error?.code === 'number' ? error.code : 0, stdout, stderr });
      },
    );
  });
}

type Gate = 'validate' | 'reserve' | 'authorize';
interface Fixture {
  mode?: 'live' | 'simulation';
  unhealthy?: boolean;
  none?: boolean;
  reject?: Gate;
  emptyDispatch?: boolean;
  emptyReports?: boolean;
  wrongReport?: boolean;
  outcome?: 'completed' | 'partial' | 'failed' | 'unknown';
}

async function fixtureRun(fixture: Fixture, args: string[] = []) {
  const requests: string[] = [];
  const snapshot = {
    now: '2026-11-12T08:00:00.000Z',
    version: 1,
    shipments: [{ id: 'synthetic-reefer', status: 'in_transit', reefer: true, etaAt: '2026-11-12T09:00:00.000Z' }],
    plans: [],
    incidents: [],
  };
  const server = createServer((request, reply) => {
    request.resume();
    const path = request.url ?? '';
    requests.push(`${request.method} ${path}`);
    let response: unknown;
    reply.setHeader('content-type', 'application/json');
    switch (path) {
      case '/health':
        if (fixture.unhealthy) reply.statusCode = 503;
        response = { mode: fixture.mode ?? 'simulation' };
        break;
      case '/api/v1/network':
        response = snapshot;
        break;
      case '/api/v1/telemetry':
        response = { accepted: 3, duplicates: 0, incidentIds: [] };
        break;
      case '/api/v1/cycle':
        response = { selected: fixture.none ? [] : [{ id: 'synthetic-plan' }], incidents: [], plans: 1, stats: { nodes: 1, elapsedMs: 0 } };
        break;
      case '/api/v1/plans/synthetic-plan/validate':
        response = { validation: { passed: fixture.reject !== 'validate', rejectedBy: 'fixture denial' } };
        break;
      case '/api/v1/plans/synthetic-plan/reserve':
        response = { reservation: { status: fixture.reject === 'reserve' ? 'rejected' : 'reserved' } };
        break;
      case '/api/v1/plans/synthetic-plan/authorize':
        response = { authorization: { decision: fixture.reject === 'authorize' ? 'denied' : 'authorized' } };
        break;
      case '/api/v1/plans/synthetic-plan/dispatch':
        response = { planId: 'synthetic-plan', intents: fixture.emptyDispatch ? [] : [{ actionId: 'synthetic-action', status: 'sent' }] };
        break;
      case '/api/v1/plans/synthetic-plan/execute':
        response = { planId: 'synthetic-plan', reports: fixture.emptyReports ? [] : [{ planId: 'synthetic-plan', actionId: fixture.wrongReport ? 'wrong-action' : 'synthetic-action', outcome: fixture.outcome ?? 'completed' }] };
        break;
      default:
        reply.statusCode = 404;
        response = { error: 'unexpected fixture request' };
    }
    reply.end(JSON.stringify(response));
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  try {
    return { ...await runCli(url, args), requests };
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
}

describe('actual simulation CLI', () => {
  it('does not claim success if a cycle selects no executable plan', async () => {
    const result = await fixtureRun({ none: true });
    expect(result.code).toBe(1);
    expect(result.stderr).toContain('No selected recovery plan reached execution');
    expect(result.requests.some(path => path.includes('/plans/'))).toBe(false);
  });

  it.each(['validate', 'reserve', 'authorize'] as const)('does not claim success after %s refusal', async (reject) => {
    const result = await fixtureRun({ reject });
    expect(result.code).toBe(1);
    expect(result.stderr).toContain('No selected recovery plan reached execution');
    expect(result.requests.some(path => path.endsWith('/dispatch') || path.endsWith('/execute'))).toBe(false);
  });

  it('does not execute when a dispatch response contains no intents', async () => {
    const result = await fixtureRun({ emptyDispatch: true });
    expect(result.code).toBe(1);
    expect(result.stderr).toContain('No dispatch intents recorded');
    expect(result.requests.some(path => path.endsWith('/execute'))).toBe(false);
  });

  it('does not report completion when no execution report is returned', async () => {
    const result = await fixtureRun({ emptyReports: true });
    expect(result.code).toBe(1);
    expect(result.stderr).toContain('No execution reports recorded');
    expect(result.requests.filter(path => path.endsWith('/execute'))).toHaveLength(1);
  });

  it('does not count unrelated execution reports as completing the dispatched action', async () => {
    const result = await fixtureRun({ wrongReport: true });
    expect(result.code).toBe(1);
    expect(result.stderr).toContain('Execution reports do not match');
    expect(result.requests.filter(path => path.endsWith('/execute'))).toHaveLength(1);
  });

  it.each(['partial', 'failed', 'unknown'] as const)('reports %s execution and reassesses without retry', async (outcome) => {
    const result = await fixtureRun({ outcome });
    expect(result.code).toBe(1);
    expect(result.stderr).toContain('not all simulated actions completed');
    expect(result.requests.filter(path => path === 'POST /api/v1/cycle')).toHaveLength(2);
    expect(result.requests.filter(path => path.endsWith('/execute'))).toHaveLength(1);
  });

  it.each(['--no-dispatch', '--stall'])('supports intentional planning-only mode %s', async (flag) => {
    const result = await fixtureRun({}, [flag]);
    expect(result.code).toBe(0);
    expect(result.stdout).toContain('planning-only');
    expect(result.requests.some(path => path.includes('/plans/'))).toBe(false);
  });

  it.each([{ mode: 'live' as const }, { unhealthy: true }])('refuses non-sandbox or unhealthy endpoints before mutation', async (fixture) => {
    const result = await fixtureRun(fixture);
    expect(result.code).toBe(1);
    expect(result.requests).toEqual(['GET /health']);
  });

  it('completes the real in-memory sandbox recovery without crediting the held shipment', async () => {
    vi.stubEnv('API_SERVICE_KEY', undefined);
    vi.stubEnv('TELEMETRY_API_KEY', undefined);
    vi.stubEnv('NODE_ENV', 'test');
    const store = new MemoryStore(keralaSimulationSnapshot());
    const api = buildServer({ mode: 'simulation', store });
    try {
      const url = await api.listen({ host: '127.0.0.1', port: 0 });
      const result = await runCli(url);
      expect(result.code, result.stderr).toBe(0);
      expect(result.stdout).toContain('simulated action');
      const snapshot = await store.loadSnapshot();
      expect(snapshot.requirements.find(r => r.id === 'R-VAX')?.servedQty).toBe(48);
      expect(snapshot.requirements.find(r => r.id === 'R-INS')?.servedQty).toBe(0);
      expect(snapshot.shipments.some(shipment => shipment.qualityHold)).toBe(true);
      expect(snapshot.incidents.some(incident => incident.kind === 'invariant')).toBe(false);
    } finally {
      await api.close();
      await store.close();
      vi.unstubAllEnvs();
    }
  });
});
