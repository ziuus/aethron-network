import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { Permission, RawTelemetryEvent } from '@sc/contracts';
import {
  detectAll,
  latestStart,
  projectNetwork,
  runCycle,
  validatePlan,
} from '@sc/domain';
import { actorFrom, hasPermission } from './auth.js';
import { buildDashboard } from './dashboard.js';
import type { ApiStore } from './store.js';

const telemetrySchema = z.object({
  eventId: z.string().min(1),
  source: z.enum(['device', 'driver_app', 'manual']),
  shipmentId: z.string().min(1),
  observedAt: z.string().datetime(),
  recordedAt: z.string().datetime(),
  tempC: z.number().finite(),
  lat: z.number().finite(),
  lon: z.number().finite(),
  seq: z.number().int().nonnegative(),
  apiKeyId: z.string().optional(),
});

const executeSchema = z.object({ partialQty: z.number().nonnegative().optional() }).default({});

export interface ServerOptions {
  store: ApiStore;
  logger?: boolean;
}

export interface ApiMetrics {
  cycles: number;
  telemetry: number;
  dispatches: number;
  executions: number;
}

export function buildServer(options: ServerOptions): FastifyInstance {
  const { store } = options;
  const app = Fastify({ logger: options.logger ?? false, bodyLimit: 1_000_000 });
  const metrics: ApiMetrics = { cycles: 0, telemetry: 0, dispatches: 0, executions: 0 };

  const requirePermission = (permission: Permission) => async (request: FastifyRequest, reply: FastifyReply) => {
    const actor = actorFrom(request);
    if (!hasPermission(actor, permission)) {
      return reply.code(403).send({ error: 'forbidden', permission });
    }
  };

  const requireTelemetryKey = async (request: FastifyRequest, reply: FastifyReply) => {
    const expected = process.env.TELEMETRY_API_KEY;
    if (!expected) return;
    if (request.headers['x-api-key'] !== expected) return reply.code(401).send({ error: 'invalid telemetry key' });
  };

  app.setErrorHandler((error, _request, reply) => {
    const err = error as { statusCode?: number; message?: string };
    reply.code(err.statusCode ?? 500).send({ error: err.message ?? 'internal error' });
  });

  app.get('/health', async () => {
    const snapshot = await store.loadSnapshot();
    return { status: 'ok', store: store.kind, version: snapshot.version, now: snapshot.now };
  });

  app.get('/metrics', async (_request, reply) => {
    const snapshot = await store.loadSnapshot();
    const plans = snapshot.plans;
    const lines = [
      '# HELP sc_snapshot_version Current ledger snapshot version',
      '# TYPE sc_snapshot_version gauge',
      `sc_snapshot_version ${snapshot.version}`,
      '# TYPE sc_incidents_open gauge',
      `sc_incidents_open ${snapshot.incidents.filter((i) => i.status !== 'resolved' && i.status !== 'closed_unverified').length}`,
      '# TYPE sc_plans_total gauge',
      `sc_plans_total ${plans.length}`,
      '# TYPE sc_dispatch_intents_total counter',
      `sc_dispatch_intents_total ${plans.reduce((n, p) => n + (p.dispatch?.length ?? 0), 0)}`,
      '# TYPE sc_cycles_total counter',
      `sc_cycles_total ${metrics.cycles}`,
      '# TYPE sc_telemetry_events_total counter',
      `sc_telemetry_events_total ${metrics.telemetry}`,
    ];
    return reply.type('text/plain; version=0.0.4').send(`${lines.join('\n')}\n`);
  });

  app.get('/api/v1/snapshot', async () => {
    const snapshot = await store.loadSnapshot();
    return buildDashboard(snapshot);
  });

  app.get('/api/v1/plans/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const plan = await store.getPlan(id);
    if (!plan) return reply.code(404).send({ error: 'plan not found' });
    return plan;
  });

  app.post('/api/v1/cycle', { preHandler: requirePermission('plan:replan') }, async (request) => {
    const actor = actorFrom(request);
    const snapshot = await store.loadSnapshot();
    const result = runCycle(snapshot);
    await store.saveCycle(result);
    metrics.cycles += 1;
    await store.audit(actor, 'cycle.run', `snapshot:${snapshot.version}`, {
      incidents: result.incidents.length,
      selected: result.selected.map((p) => p.id),
    });
    const dashboard = buildDashboard(await store.loadSnapshot());
    return {
      version: snapshot.version,
      baseline: result.baseline,
      selected: result.selected,
      incidents: result.incidents,
      plans: result.plans.length,
      stats: result.stats,
      notes: result.notes,
      kpis: dashboard.kpis,
    };
  });

  app.post('/api/v1/plans/:id/validate', { preHandler: requirePermission('plan:replan') }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const plan = await store.getPlan(id);
    if (!plan) return reply.code(404).send({ error: 'plan not found' });
    const snapshot = await store.loadSnapshot();
    const validation = validatePlan(snapshot, plan, { currentVersion: snapshot.version });
    plan.validation = validation;
    plan.status = validation.passed ? 'validated' : 'rejected';
    await store.savePlan(plan);
    await store.audit(actorFrom(request), 'plan.validate', id, { passed: validation.passed, rejectedBy: validation.rejectedBy });
    return { planId: id, validation };
  });

  app.post('/api/v1/plans/:id/reserve', { preHandler: requirePermission('plan:authorize') }, async (request, reply) => {
    const { id } = request.params as { id: string };
    try {
      const reservation = await store.reserve(id, actorFrom(request));
      if (reservation.status === 'rejected') return reply.code(409).send({ reservation });
      return { planId: id, reservation };
    } catch (error) {
      return reply.code(404).send({ error: (error as Error).message });
    }
  });

  app.post('/api/v1/plans/:id/authorize', { preHandler: requirePermission('plan:authorize') }, async (request, reply) => {
    const { id } = request.params as { id: string };
    try {
      const authorization = await store.authorize(id, actorFrom(request));
      if (authorization.decision !== 'authorized') return reply.code(403).send({ authorization });
      return { planId: id, authorization };
    } catch (error) {
      return reply.code(404).send({ error: (error as Error).message });
    }
  });

  app.post('/api/v1/plans/:id/dispatch', { preHandler: requirePermission('plan:execute') }, async (request, reply) => {
    const { id } = request.params as { id: string };
    try {
      const intents = await store.dispatch(id);
      if (intents.length === 0) return reply.code(409).send({ error: 'dispatch gates not satisfied', intents });
      metrics.dispatches += 1;
      await store.audit(actorFrom(request), 'plan.dispatch', id, { intents: intents.length });
      return { planId: id, intents };
    } catch (error) {
      return reply.code(404).send({ error: (error as Error).message });
    }
  });

  app.post('/api/v1/plans/:id/execute', { preHandler: requirePermission('plan:execute') }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const parsed = executeSchema.safeParse(request.body ?? {});
    if (!parsed.success) return reply.code(400).send({ error: 'invalid body', issues: parsed.error.issues });
    try {
      const result = await store.execute(id, parsed.data);
      if (result.reports.length === 0) {
        return reply.code(409).send({ error: 'execution blocked: gates not satisfied or replay duplicate', duplicates: result.duplicates });
      }
      metrics.executions += 1;
      await store.audit(actorFrom(request), 'plan.executed', id, { reports: result.reports.length });
      return { planId: id, ...result };
    } catch (error) {
      return reply.code(404).send({ error: (error as Error).message });
    }
  });

  app.post('/api/v1/telemetry', { preHandler: requireTelemetryKey }, async (request, reply) => {
    const raw = request.body as unknown;
    const list = Array.isArray(raw) ? raw : (raw as { events?: unknown }).events ?? [raw];
    if (!Array.isArray(list) || list.length === 0 || list.length > 500) {
      return reply.code(400).send({ error: 'send one event, an array, or {events:[...]} (max 500)' });
    }
    const events: RawTelemetryEvent[] = [];
    for (const item of list) {
      const parsed = telemetrySchema.safeParse(item);
      if (!parsed.success) return reply.code(400).send({ error: 'invalid telemetry event', issues: parsed.error.issues });
      events.push(parsed.data);
    }
    const result = await store.ingestTelemetry(events);
    metrics.telemetry += result.accepted;
    await store.audit({ id: 'telemetry-gateway', role: 'admin', permissions: ['simulator:run'] }, 'telemetry.ingested', `${result.accepted} events`, { ...result });
    return result;
  });

  app.get('/api/v1/telemetry/:shipmentId', async (request, reply) => {
    const { shipmentId } = request.params as { shipmentId: string };
    const snapshot = await store.loadSnapshot();
    const shipment = snapshot.shipments.find((s) => s.id === shipmentId);
    if (!shipment) return reply.code(404).send({ error: 'shipment not found' });
    const detected = detectAll(snapshot).incidents.find((i) => i.shipmentId === shipmentId && i.kind === 'cold_excursion');
    return {
      shipmentId,
      lastTemperatureC: shipment.temperatureC ?? null,
      lastPingAt: shipment.lastPingAt ?? null,
      breach: detected != null || snapshot.incidents.some((i) => i.shipmentId === shipmentId && i.kind === 'cold_excursion' && i.status !== 'resolved'),
      incidents: snapshot.incidents.filter((i) => i.shipmentId === shipmentId),
    };
  });

  app.post('/api/v1/incidents/:id/ack', { preHandler: requirePermission('alert:ack') }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const ok = await store.acknowledgeIncident(id, actorFrom(request));
    if (!ok) return reply.code(404).send({ error: 'incident not found' });
    return { incidentId: id, acknowledged: true };
  });

  app.get('/api/v1/meta', async () => {
    const snapshot = await store.loadSnapshot();
    const projection = projectNetwork(snapshot);
    return {
      store: store.kind,
      version: snapshot.version,
      policy: snapshot.policy,
      latestStartExample: latestStart(snapshot.now, 45, snapshot.policy),
      coverage: 'bounded_horizon',
      projectedRequirements: projection.requirements.length,
      skills: ['reallocate', 'reroute', 'reschedule', 'acquire', 'split_combine', 'protect_restrict', 'reconcile', 'investigate_verify'],
    };
  });

  app.get('/api/v1/audit', { preHandler: requirePermission('admin') }, async () => {
    const anyStore = store as ApiStore & { auditEntries?: () => unknown };
    return { entries: anyStore.auditEntries?.() ?? [] };
  });

  return app;
}
