import type { NetworkSnapshot } from '@sc/contracts';
import type { Actor } from '../../api/src/auth.js';

export class UpstreamError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly body?: unknown,
  ) {
    super(message);
  }
}

export interface ApiClient {
  team?(actor:Actor,input?:unknown):Promise<unknown>;
  verifyAccount?(input:unknown):Promise<{user:import('@sc/contracts').User|null}>;
  manifest?(actor:Actor,input:unknown):Promise<unknown>;
  record?(actor: Actor, input: unknown): Promise<unknown>;
  delivery?(actor: Actor, report?: unknown): Promise<unknown>;
  deliveryStatus?(actor: Actor, body: unknown): Promise<unknown>;
  receiveShipment?(shipmentId: string, actor: Actor, body?: unknown): Promise<unknown>;
  observations?(): Promise<{ store: string; metrics: Record<string, number> }>;
  snapshot(): Promise<NetworkSnapshot>;
  scenario(name: string, actor: Actor): Promise<unknown>;
  audit(actor: Actor): Promise<unknown>;
  cycle(actor: Actor): Promise<unknown>;
  validate(planId: string, actor: Actor): Promise<unknown>;
  reserve(planId: string, actor: Actor): Promise<unknown>;
  authorize(planId: string, actor: Actor): Promise<unknown>;
  dispatch(planId: string, actor: Actor): Promise<unknown>;
  execute(planId: string, actor: Actor, options: { partialQty?: number }): Promise<unknown>;
  acknowledge(incidentId: string, actor: Actor): Promise<unknown>;
  telemetry(event: Record<string, unknown>): Promise<unknown>;
}

export class HttpApiClient implements ApiClient {
  constructor(
    private readonly baseUrl = process.env.API_BASE_URL ?? 'http://localhost:4400',
    private readonly fetchImpl: typeof fetch = fetch,
    private readonly mode: 'live' | 'simulation' = (process.env.OPERATING_MODE as 'live' | 'simulation') ?? 'simulation',
  ) {}

  team(actor:Actor,input?:unknown){
    return this.call('/api/v1/team',input===undefined?{method:'GET'}:{method:'POST',body:JSON.stringify(input)},actor)
  }
  verifyAccount(input:unknown){
    return this.call<{user:import('@sc/contracts').User|null}>('/api/v1/team/verify',{method:'POST',body:JSON.stringify(input)})
  }
  async observations() {
    const [health, response] = await Promise.all([
      this.call<{ store: string }>('/health', { method: 'GET' }),
      this.fetchImpl(this.baseUrl + '/metrics', { signal: AbortSignal.timeout(3000) }),
    ]);
    if (!response.ok) throw new UpstreamError(503, 'Metrics unavailable');
    const metrics: Record<string, number> = {};
    for (const line of (await response.text()).split('\n')) {
      const [key, value] = line.split(' ');
      if (/^sc_[a-z_]+$/.test(key) && Number.isFinite(Number(value))) metrics[key] = Number(value);
    }
    return { store: health.store, metrics };
  }

  private headers(actor?: Actor): Record<string, string> {
    const headers: Record<string, string> = {'x-operating-mode': this.mode};
    if (actor) {
      headers['x-actor-id'] = actor.id;
      headers['x-actor-role'] = actor.role;
      if (actor.scope) headers['x-actor-scope'] = actor.scope.join(',');
    }
    if (process.env.API_SERVICE_KEY) headers['x-service-key'] = process.env.API_SERVICE_KEY;
    if (process.env.TELEMETRY_API_KEY) headers['x-api-key'] = process.env.TELEMETRY_API_KEY;
    return headers;
  }

  private async call<T>(path: string, init: RequestInit, actor?: Actor): Promise<T> {
    const response = await this.fetchImpl(`${this.baseUrl}${path}`, {
      signal: AbortSignal.timeout(10000),
      ...init,redirect:'error',
      headers: {
        ...this.headers(actor),
        ...(init.body ? { 'content-type': 'application/json' } : {}),
        ...(init.headers as Record<string, string> | undefined),
      },
    });
    const text = await response.text();
    const body = text ? (JSON.parse(text) as unknown) : undefined;
    if (!response.ok)
      throw new UpstreamError(response.status, (body as { error?: string })?.error ?? response.statusText, body);
    return body as T;
  }

  manifest(actor:Actor,input:unknown){return this.call('/api/v1/manifest',{method:'POST',body:JSON.stringify(input)},actor)}
  record(actor: Actor, input: unknown) {
    return this.call('/api/v1/records', { method: 'POST', body: JSON.stringify(input) }, actor);
  }
  delivery(actor: Actor, report?: unknown) {
    return report === undefined
      ? this.call('/api/v1/delivery', { method: 'GET' }, actor)
      : this.call('/api/v1/delivery/issues', { method: 'POST', body: JSON.stringify(report) }, actor);
  }
  deliveryStatus(actor: Actor, body: unknown) {
    return this.call('/api/v1/delivery/status', { method: 'POST', body: JSON.stringify(body) }, actor);
  }
  receiveShipment(shipmentId: string, actor: Actor, body?: unknown) {
    return this.call(`/api/v1/shipments/${shipmentId}/receive`, { method: 'POST', body: JSON.stringify(body ?? {}) }, actor);
  }
  snapshot(): Promise<NetworkSnapshot> {
    return this.call<NetworkSnapshot>('/api/v1/network', { method: 'GET' });
  }
  scenario(name: string, actor: Actor) {
    return this.call('/api/v1/simulator/' + name, { method: 'POST' }, actor);
  }
  audit(actor: Actor) {
    return this.call('/api/v1/audit', { method: 'GET' }, actor);
  }
  cycle(actor: Actor): Promise<unknown> {
    return this.call('/api/v1/cycle', { method: 'POST' }, actor);
  }
  validate(planId: string, actor: Actor): Promise<unknown> {
    return this.call(`/api/v1/plans/${planId}/validate`, { method: 'POST' }, actor);
  }
  reserve(planId: string, actor: Actor): Promise<unknown> {
    return this.call(`/api/v1/plans/${planId}/reserve`, { method: 'POST' }, actor);
  }
  authorize(planId: string, actor: Actor): Promise<unknown> {
    return this.call(`/api/v1/plans/${planId}/authorize`, { method: 'POST' }, actor);
  }
  dispatch(planId: string, actor: Actor): Promise<unknown> {
    return this.call(`/api/v1/plans/${planId}/dispatch`, { method: 'POST' }, actor);
  }
  execute(planId: string, actor: Actor, options: { partialQty?: number }): Promise<unknown> {
    return this.call(`/api/v1/plans/${planId}/execute`, { method: 'POST', body: JSON.stringify(options) }, actor);
  }
  acknowledge(incidentId: string, actor: Actor): Promise<unknown> {
    return this.call(`/api/v1/incidents/${incidentId}/ack`, { method: 'POST' }, actor);
  }
  telemetry(event: Record<string, unknown>): Promise<unknown> {
    return this.call('/api/v1/telemetry', { method: 'POST', body: JSON.stringify(event) });
  }
}
