import {canRecord} from '@sc/contracts';
import {operationalSnapshot} from './onboard.js';
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify';
import { DELIVERY_ISSUES, type Delivery, type DeliveryStatusAction } from '@sc/contracts';
import { z } from 'zod';
import type { Permission, RawTelemetryEvent } from '@sc/contracts';
import {
  detectAll,
  donorSurplus,
  keralaSimulationSnapshot,
  latestStart,
  projectNetwork,
  replenishmentDrafts,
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
  lat: z.number().min(-90).max(90),
  lon: z.number().min(-180).max(180),
  seq: z.number().int().nonnegative(),
  apiKeyId: z.string().optional(),
});

const executeSchema = z.object({ partialQty: z.number().int().nonnegative().optional() }).default({});

export interface ServerOptions {
  mode?:'live'|'simulation';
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
  const mode=options.mode??'simulation',live=mode==='live';
  if(live&&store.kind!=='postgres')throw new Error('Live requires PostgreSQL');
  let timer:ReturnType<typeof setInterval>|undefined;
  let ticking=false;
  let speed: 1 | 2 | 5 = 1;
  function pause(){clearInterval(timer);timer=undefined}
  const app = Fastify({ logger: options.logger ?? false, bodyLimit: 1_000_000 });
  const serviceKey = process.env.API_SERVICE_KEY;
  if (process.env.NODE_ENV === 'production' && (!serviceKey || !process.env.TELEMETRY_API_KEY)) {
    throw new Error('API_SERVICE_KEY and TELEMETRY_API_KEY required');
  }
  app.addHook('onRequest', async (request, reply) => {
    const path=request.url.split('?')[0];
    if (
      serviceKey &&
      !(live&&path==='/api/v1/telemetry'&&request.method==='POST') && request.url !== '/health' &&
      request.url !== '/metrics' &&
      request.headers['x-service-key'] !== serviceKey
    ) {
      return reply.code(401).send({ error: 'service authentication required' });
    }
    if(path.startsWith('/api/')&&(live||request.headers['x-operating-mode'])&&request.headers['x-operating-mode']!==mode)return reply.code(409).send({error:'Operating mode mismatch'});
    if(live&&(path.includes('/simulator/')||/\/(execute|dispatch)$/.test(path)))return reply.code(409).send({error:'Live physical adapters unavailable'});
    if (
      request.headers['x-actor-role'] === 'driver' &&
      !['/api/v1/delivery', '/api/v1/delivery/issues', '/api/v1/delivery/status'].includes(path)
    )
      return reply.code(403).send({ error: 'delivery access only' });
  });
  const metrics: ApiMetrics = { cycles: 0, telemetry: 0, dispatches: 0, executions: 0 };

  let failures = 0,
    conflicts = 0,
    planningMs = 0,
    latencyMs = 0,
    requests = 0;
  app.addHook('onResponse', async (request, reply) => {
    requests++;
    latencyMs += reply.elapsedTime;
    if (reply.statusCode >= 400 && request.url.endsWith('/reserve')) conflicts++;
    if (reply.statusCode >= 400 && (request.url.endsWith('/execute') || request.url.endsWith('/cycle'))) failures++;
  });

  const requirePermission = (permission: Permission) => async (request: FastifyRequest, reply: FastifyReply) => {
    const actor = actorFrom(request);
    if (!hasPermission(actor, permission)) {
      return reply.code(403).send({ error: 'forbidden', permission });
    }
  };

  const requireTelemetryKey = async (request: FastifyRequest, reply: FastifyReply) => {
    const expected = process.env.TELEMETRY_API_KEY;
    if (!expected){ if(live)return reply.code(503).send({error:'Telemetry gateway unavailable'});return;}
    if (request.headers['x-api-key'] !== expected) return reply.code(401).send({ error: 'invalid telemetry key' });
  };

  app.setErrorHandler((error, _request, reply) => {
    const err = error as { statusCode?: number; message?: string };
    if(!err.statusCode||err.statusCode>=500){_request.log.error(error);return reply.code(500).send({error:'Operation failed'})}
    reply.code(err.statusCode).send({error:err.message});
  });

  app.get('/health', async () => {
    const snapshot = await store.loadSnapshot();
    return { status: 'ok',mode, store: store.kind, version: snapshot.version, now: snapshot.now };
  });

  app.get('/metrics', async (_request, reply) => {
    const snapshot = await store.loadSnapshot();
    const plans = snapshot.plans;
    const ages = snapshot.shipments
      .filter((s) => s.status === 'in_transit' || s.status === 'delayed')
      .map((s) =>
        s.lastPingAt ? Math.max(0, (Date.parse(snapshot.now) - Date.parse(s.lastPingAt)) / 1000) : Infinity,
      );
    const lines = [
      `sc_http_requests_total ${requests}`,
      `sc_http_duration_seconds_sum ${latencyMs / 1000}`,
      `sc_planning_last_seconds ${planningMs / 1000}`,
      `sc_plan_execution_errors_total ${failures}`,
      `sc_reservation_errors_total ${conflicts}`,
      `sc_stale_heartbeats ${ages.filter((age) => age > 900).length}`,
      `sc_oldest_ping_seconds ${ages.includes(Infinity) ? '+Inf' : Math.max(0, ...ages)}`,
      `sc_requirements_fulfilled ${snapshot.requirements.filter((r) => r.status === 'fulfilled').length}`,
      `sc_requirements_total ${snapshot.requirements.length}`,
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

  app.get('/api/v1/network', async () => {
    const snapshot = await store.loadSnapshot();
    snapshot.mode=mode;
    snapshot.simulationRunning=Boolean(timer);
    snapshot.simulationSpeed=speed;
    snapshot.demoReset=!live&&!!store.sandbox;
    snapshot.integrations = {
      telemetryGateway: !live || process.env.TELEMETRY_API_KEY ? 'configured' : 'unconfigured',
      dispatchAdapter: live ? 'unavailable' : 'simulated',
      receiptAdapter: live ? 'unavailable' : 'simulated',
    };
    snapshot.restocks ??= replenishmentDrafts(snapshot);
    snapshot.outlook = Object.fromEntries(
      projectNetwork(snapshot).requirements.map(({ requirementId, onTimeQty, gapAtDeadline }) => [
        requirementId,
        { onTimeQty, gapAtDeadline },
      ]),
    );
    snapshot.transferable = Object.fromEntries(
      snapshot.holdings.map((h) => [h.batchId + '@' + h.locationId, donorSurplus(snapshot, h.batchId, h.locationId)]),
    );
    const history = await store.telemetryHistory();
    snapshot.readings = Object.fromEntries(
      [...history].map(([id, list]) => [
        id,
        list.slice(-120).map(({ tempC, observedAt, lat, lon }) => ({ tempC, observedAt, lat, lon })),
      ]),
    );
    for (const shipment of snapshot.shipments) {
      const latest = history.get(shipment.id)?.at(-1);
      if (latest) shipment.position = { lat: latest.lat, lon: latest.lon, observedAt: latest.observedAt };
    }
    return snapshot;
  });

  app.get('/api/v1/plans/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const plan = await store.getPlan(id);
    if (!plan) return reply.code(404).send({ error: 'plan not found' });
    return plan;
  });

  if(live&&store.team){
    const team=store.team;
    app.post('/api/v1/team/verify',async(request,reply)=>{
      if(!serviceKey&&process.env.NODE_ENV!=='test')return reply.code(503).send({error:'Service authentication required'});
      return {user:await team.verify(request.body)};
    });
    app.get('/api/v1/team',async(request,reply)=>{
      const actor=actorFrom(request);
      if(!['dispatcher','supervisor','admin'].includes(actor.role))return reply.code(403).send({error:'Team access denied'});
      return team.list(actor.role==='dispatcher');
    });
    app.post('/api/v1/team',{preHandler:requirePermission('audit:read')},async(request,reply)=>{
      const actor=actorFrom(request);
      reply.header('Cache-Control','no-store');
      if(actor.role!=='supervisor')return reply.code(403).send({error:'Supervisor required'});
      const result=await team.create(request.body,actor.id);
      await store.audit(actor,'account.created',result.id,{role:result.role});
      return result;
    });
  }
  if(live)app.post('/api/v1/manifest',{preHandler:requirePermission('audit:read')},async(request,reply)=>{
    const actor=actorFrom(request);
    if(!store.initialize||!['supervisor','admin'].includes(actor.role))return reply.code(403).send({error:'Supervisor required'});
    const s=await store.loadSnapshot();
    if(s.locations.length)return reply.code(409).send({error:'Initial manifest already accepted'});
    const data=operationalSnapshot(request.body,s);
    await store.initialize(data,'live');
    await planCycle(actor);
    return {locations:data.locations.length,shipments:data.shipments.length,requirements:data.requirements.length};
  });

  app.post('/api/v1/records', { preHandler: requirePermission('read') }, async (request, reply) => {
    const actor = actorFrom(request);
    if (!store.addLiveRecord || !canRecord(actor.role,(request.body as {kind?:string})?.kind))
      return reply.code(403).send({ error: 'Supervisor required' });
    const parsed = z
      .object({
        kind: z.enum(['location','product','vehicle', 'batch', 'requirement', 'shipment']),
        record: z.record(z.string(), z.unknown()),
      })
      .strict()
      .safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: 'Invalid record payload' });
    try {
      await store.addLiveRecord(parsed.data.kind, parsed.data.record, actor);
      await planCycle(actor);
      return { recorded: true, kind: parsed.data.kind };
    } catch (error) {
      return reply.code((error as {statusCode?:number}).statusCode===403?403:400).send({ error: 'Check ID, assignment, availability, quantity and dates.' });
    }
  });

  app.post('/api/v1/cycle', { preHandler: requirePermission('plan:replan') }, async (request) => planCycle(actorFrom(request)));
  async function planCycle(actor:ReturnType<typeof actorFrom>){
    const snapshot = await store.loadSnapshot();
    const history = await store.telemetryHistory();
    const start = performance.now();
    const result = runCycle(snapshot, history);
    planningMs = performance.now() - start;
    for (const plan of result.selected) plan.recommended = true;
    await store.saveCycle(result,snapshot);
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
  }

  app.post('/api/v1/plans/:id/validate', { preHandler: requirePermission('plan:replan') }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const plan = await store.getPlan(id);
    if (!plan) return reply.code(404).send({ error: 'plan not found' });
    const snapshot = await store.loadSnapshot();
    const validation = validatePlan(snapshot, plan, { currentVersion: snapshot.version });
    if (plan.dispatch?.length || plan.reservation?.status === 'reserved')
      return reply.code(409).send({ error: 'Plan already committed' });
    plan.validation = validation;
    plan.status = validation.passed ? 'validated' : 'rejected';
    await store.savePlan(plan);
    await store.audit(actorFrom(request), 'plan.validate', id, {
      passed: validation.passed,
      rejectedBy: validation.rejectedBy,
    });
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

  app.post(
    '/api/v1/plans/:id/authorize',
    { preHandler: requirePermission('plan:authorize') },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      try {
        const authorization = await store.authorize(id, actorFrom(request));
        if (authorization.decision !== 'authorized') return reply.code(403).send({ authorization });
        return { planId: id, authorization };
      } catch (error) {
        return reply.code(404).send({ error: (error as Error).message });
      }
    },
  );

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
        return reply
          .code(409)
          .send({ error: 'execution blocked: gates not satisfied or replay duplicate', duplicates: result.duplicates });
      }
      metrics.executions += 1;
      // Execution already committed. A planner outage must not invite a duplicate send.
      await planCycle(actorFrom(request)).catch(error=>app.log.error(error,'Post-execution reassessment failed'));
      await store.audit(actorFrom(request), 'plan.executed', id, { reports: result.reports.length });
      return { planId: id, ...result };
    } catch (error) {
      return reply.code(404).send({ error: (error as Error).message });
    }
  });

  app.post('/api/v1/telemetry', { preHandler: requireTelemetryKey }, async (request, reply) => {
    const raw = request.body as unknown;
    const list = Array.isArray(raw) ? raw : ((raw as { events?: unknown })?.events ?? [raw]);
    if (!Array.isArray(list) || list.length === 0 || list.length > 500) {
      return reply.code(400).send({ error: 'send one event, an array, or {events:[...]} (max 500)' });
    }
    const events: RawTelemetryEvent[] = [];
    for (const item of list) {
      const parsed = telemetrySchema.safeParse(item);
      if (!parsed.success)
        return reply.code(400).send({ error: 'invalid telemetry event', issues: parsed.error.issues });
      events.push(parsed.data);
    }
    const shipments = (await store.loadSnapshot()).shipments;
    if (
      events.some(
        (e) => !shipments.some((s) => s.id === e.shipmentId) || Date.parse(e.recordedAt) < Date.parse(e.observedAt),
      )
    ) {
      return reply.code(400).send({ error: 'unknown shipment or invalid event time' });
    }
    if(live&&events.some(e=>e.apiKeyId==='scenario-driver'||e.eventId.startsWith('sim-')||Date.parse(e.recordedAt)>Date.now()+30000))return reply.code(400).send({error:'Invalid live telemetry provenance or time'});
    const result = await store.ingestTelemetry(events);
    if (result.accepted) await planCycle({ id: 'telemetry-cycle', role: 'operator', permissions: ['plan:replan'] });
    if (result.accepted && result.incidentIds.length)
      app.log.warn({ incidentIds: result.incidentIds }, 'Telemetry requires review');
    metrics.telemetry += result.accepted;
    await store.audit(
      { id: 'telemetry-gateway', role: 'admin', permissions: ['simulator:run'] },
      'telemetry.ingested',
      `${result.accepted} events`,
      { ...result },
    );
    return result;
  });

  app.get('/api/v1/telemetry/:shipmentId', async (request, reply) => {
    const { shipmentId } = request.params as { shipmentId: string };
    const snapshot = await store.loadSnapshot();
    const shipment = snapshot.shipments.find((s) => s.id === shipmentId);
    if (!shipment) return reply.code(404).send({ error: 'shipment not found' });
    const detected = detectAll(snapshot).incidents.find(
      (i) => i.shipmentId === shipmentId && i.kind === 'cold_excursion',
    );
    return {
      shipmentId,
      lastTemperatureC: shipment.temperatureC ?? null,
      lastPingAt: shipment.lastPingAt ?? null,
      breach:
        detected != null ||
        snapshot.incidents.some(
          (i) => i.shipmentId === shipmentId && i.kind === 'cold_excursion' && i.status !== 'resolved',
        ),
      incidents: snapshot.incidents.filter((i) => i.shipmentId === shipmentId),
    };
  });

  app.post('/api/v1/incidents/:id/ack', { preHandler: requirePermission('alert:ack') }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const actor=actorFrom(request);
    const incident=(await store.loadSnapshot()).incidents.find(i=>i.id===id);
    if(incident?.severity==='critical'&&!['supervisor','admin'].includes(actor.role))return reply.code(403).send({error:'Supervisor review required'});
    const ok = await store.acknowledgeIncident(id,actor);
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
      skills: [
        'reallocate',
        'reroute',
        'reschedule',
        'acquire',
        'split_combine',
        'protect_restrict',
        'reconcile',
        'investigate_verify',
      ],
    };
  });

  // Only a server-authenticated subject can match the shipment's driver key.
  // Never accept an assignment or a driver name from the browser.
  app.get('/api/v1/delivery', { preHandler: requirePermission('delivery:own') }, async (request, reply) => {
    const actor = actorFrom(request);
    if (actor.role !== 'driver') return reply.code(403).send({ error: 'driver only' });
    const s = await store.loadSnapshot();
    const history = await store.telemetryHistory();
    const loc = (id: string) => s.locations.find((x) => x.id === id);
    const deliveries: Delivery[] = s.shipments
      .filter((x) => x.driver === actor.id)
      .map((x) => {
        const originLoc = loc(x.originLocationId);
        const destLoc = loc(x.destinationLocationId);
        const rawTrail = (history.get(x.id) ?? []).slice(-20);
        const authorized=s.plans.filter(p=>p.snapshotVersion===s.version&&p.authorization?.decision==='authorized'&&['authorized','dispatched'].includes(p.status)).flatMap(p=>p.actions).find(a=>'shipmentId' in a&&a.shipmentId===x.id);
        const latest = rawTrail.at(-1) ?? (x.position ? { lat: x.position.lat, lon: x.position.lon, observedAt: x.position.observedAt, tempC: x.temperatureC } : undefined);
        return {
          id: x.id,
          vehicle: x.vehicleId,
          origin: originLoc?.name ?? x.originLocationId,
          destination: destLoc?.name ?? x.destinationLocationId,
          departAt: x.departAt,
          etaAt: x.etaAt,
          arrivedAt: x.arrivedAt,
          status: x.status,
          distanceKm: x.distanceKm,
          temperatureC: x.temperatureC,
          lastPingAt: x.lastPingAt,
          held: Boolean(x.qualityHold),
          instructions: x.qualityHold
            ? 'Quality hold active — do not hand over cargo until supervisor clearance.'
            : authorized?.kind==='reroute'?'Reroute authorized to '+(loc(authorized.toLocationId)?.name??authorized.toLocationId)+'. Confirm with dispatch before changing route.':
              authorized?.kind==='reschedule'?'Schedule change authorized. Confirm the new delivery window with dispatch.':
              x.status === 'planned'
              ? 'Check cargo temperature before departure. Start the trip when ready.'
              : x.status === 'arrived'
                ? 'Arrived at destination dock. Receiving inspection controls official receipt verification.'
                : x.status === 'delayed'
                  ? 'Delay flagged on route. Maintain reefer set-point and update Dispatch if blocked.'
                  : 'Keep cargo within its required range. Report any delay.',
          originCoords: originLoc ? { lat: originLoc.lat, lon: originLoc.lon } : undefined,
          destinationCoords: destLoc ? { lat: destLoc.lat, lon: destLoc.lon } : undefined,
          position: latest ? { lat: latest.lat, lon: latest.lon, observedAt: latest.observedAt } : undefined,
          trail: rawTrail.map((p) => ({ lat: p.lat, lon: p.lon, observedAt: p.observedAt, tempC: p.tempC })),
          cargo: x.cargo.map((c) => {
            const p = s.products.find((p) => p.id === c.productId);
            return {
              name: p?.name ?? c.productId,
              qty: c.qty,
              unit: p?.unit ?? 'units',
              min: p?.tempMinC ?? s.policy.coldLowerC,
              max: p?.tempMaxC ?? s.policy.coldUpperC,
            };
          }),
        };
      });
    return { deliveries, now: s.now };
  });
  app.post('/api/v1/delivery/status', { preHandler: requirePermission('delivery:own') }, async (request, reply) => {
    const actor = actorFrom(request);
    if (actor.role !== 'driver') return reply.code(403).send({ error: 'driver only' });
    const parsed = z
      .object({
        shipmentId: z.string().min(1).max(128),
        action: z.enum(['start_trip', 'mark_arrived'] as const),
        note: z.string().max(240).optional(),
      })
      .strict()
      .safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: 'Invalid delivery status action' });
    if (!store.updateShipmentStatus) return reply.code(503).send({ error: 'Delivery workflow unavailable' });
    const result = await store.updateShipmentStatus(
      parsed.data.shipmentId,
      actor.id,
      parsed.data.action as DeliveryStatusAction,
      parsed.data.note,
    );
    if (!result.ok) return reply.code(result.status).send({ error: result.error });
    await planCycle(actor);
    return result;
  });

  app.post('/api/v1/shipments/:id/receive', { preHandler: requirePermission('draft:commit') }, async (request, reply) => {
    if (!store.receiveShipment) return reply.code(503).send({ error: 'Receiving unavailable' });
    const { id } = request.params as { id: string };
    const parsed = z
      .object({ note: z.string().max(240).optional() })
      .strict()
      .default({})
      .safeParse(request.body ?? {});
    if (!parsed.success) return reply.code(400).send({ error: 'Invalid receipt payload' });
    const actor = actorFrom(request);
    const result = await store.receiveShipment(id, actor, parsed.data.note);
    if (!result.ok) return reply.code(result.status).send({ error: result.error });
    await planCycle(actor);
    return result;
  });
  app.post('/api/v1/delivery/issues', { preHandler: requirePermission('delivery:own') }, async (request, reply) => {
    const actor = actorFrom(request);
    if (actor.role !== 'driver') return reply.code(403).send({ error: 'driver only' });
    const parsed = z
      .object({ shipmentId: z.string().min(1).max(128), issue: z.enum(DELIVERY_ISSUES) })
      .strict()
      .safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: 'Invalid delivery issue' });
    const { shipmentId, issue } = parsed.data;
    const s = await store.loadSnapshot();
    if (!s.shipments.some((x) => x.driver === actor.id && x.id === shipmentId))
      return reply.code(404).send({ error: 'Delivery not assigned' });
    await store.audit(actor, 'driver.issue', shipmentId, { issue });
    return { recorded: true };
  });

  app.get('/api/v1/audit', { preHandler: requirePermission('audit:read') }, async () => {
    return { entries: await store.auditEntries() };
  });

  // A quiet device must not silence deadline or evidence warnings.
  if (live) {
    let lastBoundary = '';
    app.addHook('onReady',async()=>{
      timer=setInterval(async()=>{
        if(ticking)return;
        ticking=true;
        try{
          const s=await store.loadSnapshot();
          const active=s.shipments.filter(x=>!['arrived','cancelled','diverted'].includes(x.status));
          const open=s.requirements.filter(r=>r.status==='open');
          if(!active.length&&!open.length){lastBoundary='';return}
          const now=Date.parse(s.now);
          const timeBand=(at:string)=>Math.sign(Date.parse(at)-now)>0?
            Number(Date.parse(at)-now<=s.policy.decisionLeadMinutes*60000):2;
          const key=JSON.stringify([
            active.map(x=>[x.id,timeBand(x.etaAt),x.lastPingAt?now-Date.parse(x.lastPingAt)>5400000:null]),
            open.map(r=>[r.id,timeBand(r.latestAt)]),
            s.resources.map(r=>[r.id,r.availableFrom<=s.now,r.availableTo<=s.now]),
            s.batches.map(b=>[b.id,b.expiresAt<=s.now])
          ]);
          if(key===lastBoundary)return;
          await planCycle({id:'deadline-watch',role:'operator',permissions:['plan:replan']});
          lastBoundary=key;
        }catch(error){app.log.error(error,'Live reassessment failed')}
        finally{ticking=false}
      },60000);
      timer.unref();
    });
  }
  app.addHook('onClose',async()=>pause());
  if (!live) {
    async function emitSimulationMovement(nextNow: string) {
      const s = await store.loadSnapshot();
      const events: RawTelemetryEvent[] = [];
      let seq = Math.max(100, Math.floor(Date.parse(nextNow) / 60_000) % 100000);
      for (const sh of s.shipments) {
        if (sh.status !== 'in_transit') continue;
        const origin = s.locations.find((l) => l.id === sh.originLocationId);
        const dest = s.locations.find((l) => l.id === sh.destinationLocationId);
        if (!origin || !dest) continue;
        const span = Math.max(1, Date.parse(sh.etaAt) - Date.parse(sh.departAt));
        const rawProgress = (Date.parse(nextNow) - Date.parse(sh.departAt)) / span;
        const progress = Math.min(0.96, Math.max(0.08, Number.isFinite(rawProgress) ? rawProgress : 0.35));
        const lat = Number((origin.lat + (dest.lat - origin.lat) * progress).toFixed(4));
        const lon = Number((origin.lon + (dest.lon - origin.lon) * progress).toFixed(4));
        events.push({
          eventId: `sim-move:${sh.id}:${nextNow}`,
          shipmentId: sh.id,
          observedAt: nextNow,
          recordedAt: nextNow,
          tempC: sh.qualityHold ? (sh.temperatureC ?? 10.0) : (sh.temperatureC ?? (sh.reefer ? 4.1 : 21.5)),
          lat,
          lon,
          seq: seq++,
          source: 'device',
          apiKeyId: 'scenario-driver',
        });
      }
      if (events.length) await store.ingestTelemetry(events);
    }

    app.post(
      '/api/v1/simulator/:scenario',
      { preHandler: requirePermission('simulator:run') },
      async (request, reply) => {
        const { scenario } = request.params as { scenario: string };
        const actor = actorFrom(request);
        const step = async (action: 'advance' | 'failure' | 'shortage' | 'delay' | 'surge' | 'reset') => {
          if (ticking) return;
          ticking = true;
          try {
            await store.sandbox!(action, undefined, action === 'advance' ? speed * 15 : 15);
            if (action === 'advance') {
              const s = await store.loadSnapshot();
              await emitSimulationMovement(s.now);
            }
            if (action !== 'reset') await planCycle(actor);
          } finally {
            ticking = false;
          }
        };
        if (scenario === 'speed-1' || scenario === 'speed-2' || scenario === 'speed-5') {
          speed = Number(scenario.split('-')[1]) as 1 | 2 | 5;
          if (timer) {
            pause();
            timer = setInterval(() => void step('advance').catch((e) => { pause(); app.log.error(e); }), Math.round(24000 / speed));
            timer.unref();
          }
          await store.audit(actor, 'simulation.speed', 'sandbox', { speed });
          return { running: Boolean(timer), speed, now: (await store.loadSnapshot()).now };
        }
        if (scenario === 'normal') {
          if (!store.sandbox || ticking) return reply.code(409).send({ error: 'Sandbox busy or unavailable' });
          pause();
          await step('reset');
          await planCycle(actor);
          await store.audit(actor, 'simulation.normal', 'sandbox', {});
          return { reset: true, running: false, speed, now: (await store.loadSnapshot()).now };
        }
        if (scenario === 'infeasible') {
          if (!store.sandbox || ticking) return reply.code(409).send({ error: 'Sandbox busy or unavailable' });
          pause();
          ticking = true;
          try {
            const s = structuredClone(keralaSimulationSnapshot());
            const vaxReq = s.requirements.find((r) => r.id === 'R-VAX');
            if (vaxReq) {
              vaxReq.qtyRequested = 240;
              vaxReq.backlogQty = 240;
            }
            const veh2 = s.resources.find((r) => r.id === 'VEH-2');
            if (veh2) veh2.availableFrom = veh2.availableTo;
            await store.sandbox('reset', s);
            const { readings } = await import('../../simulator/src/readings.js');
            await store.ingestTelemetry(readings('SH-1', s.now, false));
            await planCycle(actor);
            await store.audit(actor, 'simulation.infeasible', 'sandbox', {});
            return { reset: false, running: false, speed, now: s.now };
          } finally {
            ticking = false;
          }
        }
        if (scenario === 'hospital') {
          if (!store.sandbox || ticking) return reply.code(409).send({ error: 'Sandbox unavailable' });
          pause();
          ticking = true;
          try {
            const { compoundInputs } = await import('../../simulator/src/compound.js');
            const { s, events } = compoundInputs('backup');
            await store.sandbox('reset', s);
            await store.ingestTelemetry(events);
            await planCycle(actor);
            return { now: s.now, speed };
          } finally {
            ticking = false;
          }
        }
        if (['start', 'resume', 'pause', 'advance', 'reset', 'shortage', 'failure', 'delay', 'surge'].includes(scenario)) {
          if (!store.sandbox || ticking) return reply.code(409).send({ error: 'Sandbox busy or unavailable' });
          if (scenario === 'delay' && !(await store.loadSnapshot()).shipments.some((x) => x.status === 'in_transit'))
            return reply.code(409).send({ error: 'No active in-transit shipment to delay' });
          if (scenario === 'pause' || scenario === 'reset') pause();
          if (scenario === 'start' || scenario === 'resume') {
            if (!(await store.loadSnapshot()).locations.length) await step('reset');
            timer ??= setInterval(() => void step('advance').catch((e) => { pause(); app.log.error(e); }), Math.round(24000 / speed));
            timer.unref();
          } else if (scenario === 'advance' || scenario === 'reset' || scenario === 'shortage' || scenario === 'failure' || scenario === 'delay' || scenario === 'surge') {
            await step(scenario as 'advance' | 'reset' | 'shortage' | 'failure' | 'delay' | 'surge');
          }
          await store.audit(actor, 'simulation.' + scenario, 'sandbox', {});
          return { reset: scenario === 'reset', running: !!timer, speed, now: (await store.loadSnapshot()).now };
        }
        if (scenario !== 'compound') return reply.code(400).send({ error: 'Unknown scenario' });
        const { compound } = await import('../../simulator/src/compound.js');
        return { results: await Promise.all([compound('initial'), compound('backup'), compound('short')]) };
      },
    );
  }

  return app;
}
