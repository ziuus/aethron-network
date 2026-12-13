import {canRecord} from '@sc/contracts';
import { readings } from '../../simulator/src/readings.js';
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify';
import cors from '@fastify/cors';
import websocket from '@fastify/websocket';
import type { LoginRequest, NetworkSnapshot, Permission, Role, TokenPayload } from '@sc/contracts';
import { demoAccountForRole, login, signToken, userStore, verifyToken, type UserRecord } from './auth.js';
import { MemoryCache, type Cache } from './cache.js';
import { NoopPublisher, type EventPublisher, type PushedEvent } from './events.js';
import type { ApiClient } from './upstream.js';
import { UpstreamError } from './upstream.js';

export interface BffOptions {
  mode?:'live'|'simulation';
  api: ApiClient;
  cache?: Cache;
  events?: EventPublisher;
  secret?: string;
  users?: UserRecord[];
  logger?: boolean;
  dashboardTtlSeconds?: number;
}

export interface Bff {
  app: FastifyInstance;
  version(): number;
  close(): Promise<void>;
}

const bearer = (request: FastifyRequest): string | undefined => {
  const header = request.headers.authorization;
  return header?.startsWith('Bearer ') ? header.slice(7) : undefined;
};

export async function buildBff(options: BffOptions): Promise<Bff> {
  const mode=options.mode??'simulation';
  const live=mode==='live';
  const rawSecret = options.secret ?? process.env.JWT_SECRET ?? 'dev-only-secret-change-me';
  if(live&&(!options.users&&!process.env.BFF_USERS||rawSecret.length<32))throw new Error('Live credentials required');
  const secret=mode+':'+rawSecret;
  if (rawSecret === 'dev-only-secret-change-me' && process.env.NODE_ENV === 'production') {
    throw new Error('JWT_SECRET is required in production');
  }
  if (process.env.NODE_ENV === 'production' && !process.env.BFF_USERS && !options.users)
    throw new Error('BFF_USERS required');
  const users = options.users ?? userStore();
  const cache = options.cache ?? new MemoryCache();
  const events: EventPublisher = options.events ?? new NoopPublisher();
  if(live&&!users.length)throw new Error('No live accounts configured');
  const ttl = options.dashboardTtlSeconds ?? 5;

  const app = Fastify({ logger: options.logger ? { redact: ['req.url', 'req.headers.authorization'] } : false });
  app.addHook('onSend',async(request,reply,payload)=>{
   reply.header('X-Content-Type-Options','nosniff').header('Referrer-Policy','no-referrer').header('X-Frame-Options','DENY');
   if(request.url.startsWith('/api/'))reply.header('Cache-Control','private, no-store');
   return payload;
  });
  await app.register(cors, { origin: process.env.CORS_ORIGIN ?? false, credentials: true });
  await app.register(websocket);

  let version = 0;
  const sockets = new Set<{
    socket: { send(data: string): void; on(event: string, cb: () => void): void; readyState: number };
    role: Role;
  }>();

  let hits = 0,
    misses = 0;
  const recent: { type: string; version: number; received: string }[] = [];
  const publish = (event: PushedEvent) => {
    if (event.type !== 'audit.appended') {
      recent.unshift({ type: event.type, version: event.version, received: new Date().toISOString() });
      recent.length = Math.min(recent.length, 12);
    }
    version = event.type === 'command.completed' ? version : Math.max(version + 1, event.version);
    for (const client of sockets) {
      if (client.role !== 'admin' && event.type === 'audit.appended') continue;
      try {
        client.socket.send(JSON.stringify(event));
      } catch {
        sockets.delete(client);
      }
    }
  };

  const authenticate = (request: FastifyRequest, reply: FastifyReply): TokenPayload | undefined => {
    const token = bearer(request);
    const payload = token ? verifyToken(token, secret) : undefined;
    if (!payload) {
      reply.code(401).send({ error: 'authentication required' });
      return undefined;
    }
    if (live) payload.permissions = payload.permissions.filter((p) => !['plan:execute', 'simulator:run'].includes(p));
    return payload;
  };

  const requirePermission = (
    request: FastifyRequest,
    reply: FastifyReply,
    permission: Permission,
  ): TokenPayload | undefined => {
    const payload = authenticate(request, reply);
    if (!payload) return undefined;
    const allowed = payload.permissions.includes(permission) || payload.permissions.includes('admin');
    if (!allowed) {
      reply.code(403).send({ error: `missing permission ${permission}` });
      return undefined;
    }
    return payload;
  };

  const actorOf = (payload: TokenPayload) => ({
    id: payload.sub,
    role: payload.role,
    permissions: payload.permissions,
  });

  app.get('/ready',async(_,reply)=>{
    const checks={api:false,cache:false,consumer:events.kind!=='disabled'&&events.connected!==false,connector:false,archive:false};
    try{
      const key='bff:'+mode+':readiness';await cache.set(key,'ok',5);checks.cache=await cache.get(key)==='ok'&&cache.kind==='redis';
      const metrics=await options.api.observations?.();checks.api=!!metrics;
      checks.archive=await events.archiveReady?.()??false;
      if(process.env.CONNECT_STATUS_URL){
        const r=await fetch(process.env.CONNECT_STATUS_URL,{signal:AbortSignal.timeout(2500)});
        const data=await r.json() as {connector:{state:string};tasks:{state:string}[]};
        checks.connector=r.ok&&data.connector.state==='RUNNING'&&data.tasks.length>0&&data.tasks.every(t=>t.state==='RUNNING');
      }
    }catch{ /* an unverified dependency stays false */ }
    const ready=Object.values(checks).every(Boolean);
    return reply.code(ready?200:503).send({mode,ready,checks,processingFailures:events.failures??0})
  });
  app.get('/health', async () => ({
    status: 'ok',mode,
    cache: cache.kind,
    cdc: events.kind,
    lastObservedLag: events.lag,
    version,
  }));

  app.get('/proof', async (_, reply) => {
    const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>Aethron Network · Live Technical Proof (${mode})</title>
<link rel="preconnect" href="https://fonts.googleapis.com"/>
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin/>
<link href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;600;700&family=Quicksand:wght@600;700&display=swap" rel="stylesheet"/>
<style>
  body { margin: 0; background: #0f172a; color: #e2e8f0; font-family: 'JetBrains Mono', monospace; padding: 28px 36px; }
  h1 { font-family: 'Quicksand', sans-serif; color: #38bdf8; margin: 0 0 6px; font-size: 26px; }
  .sub { color: #94a3b8; font-size: 13px; margin-bottom: 20px; display: flex; gap: 12px; align-items: center; flex-wrap: wrap; }
  button { background: #0284c7; color: #fff; border: 0; border-radius: 8px; padding: 8px 14px; font-family: 'Quicksand', sans-serif; font-weight: 700; cursor: pointer; }
  button:hover { background: #0369a1; }
  .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); gap: 16px; }
  .card { background: #1e293b; border: 1px solid #334155; border-radius: 12px; padding: 16px 18px; }
  .card h2 { margin: 0 0 10px; font-size: 12px; color: #7dd3fc; text-transform: uppercase; letter-spacing: 0.08em; }
  pre { margin: 0; font-size: 12px; line-height: 1.55; color: #f8fafc; white-space: pre-wrap; word-break: break-word; }
  .ok { color: #4ade80; font-weight: 700; }
  .bad { color: #f87171; font-weight: 700; }
</style>
</head>
<body>
  <h1>Aethron Network · Live Technical Proof (${mode.toUpperCase()})</h1>
  <div class="sub">
    <span>Real-time checks against running BFF, API, Postgres, Debezium, Redpanda, Redis &amp; MongoDB</span>
    <button id="refreshBtn" type="button">Refresh Live Checks</button>
    <button id="cacheBtn" type="button">Run Redis Cache Trace</button>
  </div>
  <div class="grid">
    <div class="card"><h2>1. Service Readiness (/ready)</h2><pre id="readyBox">Loading...</pre></div>
    <div class="card"><h2>2. Cache &amp; CDC State (/health + /api/observations)</h2><pre id="obsBox">Loading...</pre></div>
    <div class="card"><h2>3. Redis x-cache Live Probe</h2><pre id="cacheBox">Click "Run Redis Cache Trace" (or auto-runs in Simulation)...</pre></div>
    <div class="card" style="grid-column: 1 / -1;"><h2>4. Recent Committed CDC Events (Postgres WAL → Debezium → Redpanda → BFF)</h2><pre id="eventsBox">Loading...</pre></div>
  </div>
<script>
const isSim = ${JSON.stringify(!live)};
let token = '';
async function ensureToken() {
  if (token) return token;
  const saved = sessionStorage.getItem('sc_token') || localStorage.getItem('sc_token');
  if (saved) { token = saved; return token; }
  if (isSim) {
    const r = await fetch('/api/auth/demo', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ role: 'supervisor' }) });
    if (r.ok) { const d = await r.json(); token = d.token; return token; }
  }
  return '';
}
async function loadAll() {
  try {
    const [rReady, rHealth] = await Promise.all([fetch('/ready'), fetch('/health')]);
    const ready = await rReady.json();
    const health = await rHealth.json();
    document.getElementById('readyBox').innerHTML =
      '<span class="' + (ready.ready ? 'ok' : 'bad') + '">ready: ' + ready.ready + '</span>\\n' + JSON.stringify(ready, null, 2);
    const tok = await ensureToken();
    if (!tok) {
      document.getElementById('obsBox').textContent = JSON.stringify(health, null, 2) + '\\n(Sign in on / first to view authenticated /api/observations)';
      document.getElementById('eventsBox').textContent = 'Sign in on / first to stream authenticated CDC events.';
      return;
    }
    const rObs = await fetch('/api/observations', { headers: { authorization: 'Bearer ' + tok } });
    const obs = await rObs.json();
    const { recent, ...rest } = obs;
    document.getElementById('obsBox').textContent = JSON.stringify({ health, observations: rest }, null, 2);
    document.getElementById('eventsBox').textContent = (recent && recent.length)
      ? recent.slice(0, 10).map(e => JSON.stringify(e)).join('\\n')
      : 'No recent CDC events in BFF buffer yet — trigger an action in Simulation/Live.';
  } catch (err) {
    document.getElementById('readyBox').textContent = 'Error: ' + err;
  }
}
async function testCache() {
  const tok = await ensureToken();
  if (!tok) { document.getElementById('cacheBox').textContent = 'Sign in on / first.'; return; }
  const r1 = await fetch('/api/dashboard', { headers: { authorization: 'Bearer ' + tok } });
  const r2 = await fetch('/api/dashboard', { headers: { authorization: 'Bearer ' + tok } });
  document.getElementById('cacheBox').innerHTML =
    '<span class="ok">Request 1 x-cache: ' + (r1.headers.get('x-cache') || 'n/a') + '</span>\\n' +
    '<span class="ok">Request 2 x-cache: ' + (r2.headers.get('x-cache') || 'n/a') + '</span>\\n' +
    'Tested live at ' + new Date().toISOString();
  await loadAll();
}
document.getElementById('refreshBtn').onclick = loadAll;
document.getElementById('cacheBtn').onclick = testCache;
loadAll().then(() => { if (isSim) testCache(); });
</script>
</body>
</html>`;
    return reply.type('text/html; charset=utf-8').send(html);
  });

  const attempts = new Map<string, { until: number; count: number }>();
  const demoEnabled = !live && process.env.NODE_ENV !== 'production' && !options.users && !process.env.BFF_USERS;
  app.get('/api/auth/options', async () => ({
    mode,
    paired: !!process.env.OTHER_BFF_ORIGIN,
    otherOrigin: process.env.OTHER_BFF_ORIGIN,
    demo: demoEnabled,
  }));
  if (demoEnabled) {
    app.post('/api/auth/demo', async (request, reply) => {
      const reqRole = String((request.body as { role?: string } | undefined)?.role ?? '');
      const user = demoAccountForRole(reqRole);
      if (!user || !['supervisor', 'dispatcher', 'buyer', 'driver'].includes(user.role)) {
        return reply.code(400).send({ error: 'Unknown demo role' });
      }
      const { password: _password, ...publicUser } = user;
      return { token: signToken(publicUser, secret), user: publicUser };
    });
  }
  for (const method of ['GET', 'POST'] as const) {
    app.route({
      method,
      url: method === 'GET' ? '/api/delivery' : '/api/delivery/issues',
      handler: async (request, reply) => {
        const user = requirePermission(request, reply, 'delivery:own');
        if (!user) return;
        if (user.role !== 'driver') return reply.code(403).send({ error: 'driver only' });
        if (!options.api.delivery) return reply.code(503).send({ error: 'Delivery service unavailable' });
        reply.header('Cache-Control', 'private, no-store');
        const actor = actorOf(user);
        if (method === 'POST') return command(reply, () => options.api.delivery!(actor, request.body ?? {}));
        return options.api.delivery(actor);
      },
    });
  }
  app.post('/api/delivery/status', async (request, reply) => {
    const user = requirePermission(request, reply, 'delivery:own');
    if (!user) return;
    if (user.role !== 'driver') return reply.code(403).send({ error: 'driver only' });
    if (!options.api.deliveryStatus) return reply.code(503).send({ error: 'Delivery workflow unavailable' });
    reply.header('Cache-Control', 'private, no-store');
    return command(reply, () => options.api.deliveryStatus!(actorOf(user), request.body ?? {}));
  });
  if(live)app.post('/api/manifest',async(request,reply)=>{
    const user=requirePermission(request,reply,'audit:read');
    if(!user)return;
    if(!options.api.manifest)return reply.code(503).send({error:'Intake unavailable'});
    return command(reply,()=>options.api.manifest!(actorOf(user),request.body));
  });
  app.post('/api/shipments/:id/receive', async (request, reply) => {
    const user = requirePermission(request, reply, 'draft:commit');
    if (!user) return;
    if (!options.api.receiveShipment) return reply.code(503).send({ error: 'Receiving unavailable' });
    const { id } = request.params as { id: string };
    return command(reply, () => options.api.receiveShipment!(id, actorOf(user), request.body ?? {}));
  });
  app.post('/api/records', async (request, reply) => {
    const user = requirePermission(request, reply, 'read');
    if (!user) return;
    const input=request.body as {kind?:string;record?:{driver?:string}};
    if(!canRecord(user.role,input?.kind))return reply.code(403).send({error:'Not permitted for this workspace'});
    if(input.kind==='shipment'){
      const drivers=live&&options.api.team?await options.api.team(actorOf(user)) as {role:string;id:string}[]:[];
      if(![...drivers,...users].some(u=>u.role==='driver'&&u.id===input.record?.driver))return reply.code(400).send({error:'Select an active driver account'});
    }
    if (!options.api.record) return reply.code(503).send({ error: 'Record intake unavailable' });
    return command(reply, () => options.api.record!(actorOf(user), request.body ?? {}));
  });
  app.post('/api/telemetry', async (request, reply) => {
    const user = requirePermission(request, reply, 'plan:replan');
    if (!user) return;
    if (user.role === 'driver') return reply.code(403).send({ error: 'driver cannot ingest network telemetry' });
    const body = (request.body ?? {}) as Record<string, unknown>;
    return command(reply, () =>
      options.api.telemetry({
        ...body,
        source: 'manual',
        apiKeyId: `operator:${user.sub}`,
      }),
    );
  });
  app.post('/api/environment/switch',async(request,reply)=>{
    const user=authenticate(request,reply);
    if(!user)return;
    if(!['supervisor','admin'].includes(user.role))return reply.code(403).send({error:'Supervisor required'});
    const url=process.env.OTHER_BFF_ORIGIN;
    if(!url)return reply.code(503).send({error:'Second environment is not configured'});
    const target=new URL(url);
    if(!['http:','https:'].includes(target.protocol)||target.origin!==url)return reply.code(503).send({error:'Invalid environment origin'});
    const expected=live?'simulation':'live';
    const health=await fetch(target.origin+'/health',{redirect:'error',signal:AbortSignal.timeout(3000)}).catch(()=>null);
    if(!health?.ok||(await health.json() as {mode?:string}).mode!==expected)return reply.code(503).send({error:'Destination unavailable'});
    return {mode:expected,origin:target.origin};
  });
  if(live&&options.api.team){
    app.get('/api/team',async(request,reply)=>{
      const actor=authenticate(request,reply);if(!actor)return;
      if(!['dispatcher','supervisor','admin'].includes(actor.role))return reply.code(403).send({error:'Team access denied'});
      const list=await options.api.team!(actorOf(actor)) as {id:string;name:string;role:string}[];
      return [...list,...users.filter(u=>actor.role!=='dispatcher'||u.role==='driver').map(({id,name,role})=>({id,name,role}))];
    });
    app.post('/api/team',async(request,reply)=>{
      const actor=authenticate(request,reply);if(!actor)return; if(actor.role!=='supervisor')return reply.code(403).send({error:'Supervisor required'});
      const email=(request.body as {email?:unknown})?.email;
      if(typeof email!=='string'||users.some(u=>u.email.toLowerCase()===email.trim().toLowerCase()))return reply.code(409).send({error:'Choose a different email'});
      reply.header('Cache-Control','no-store');
      return command(reply,()=>options.api.team!(actorOf(actor),request.body));
    });
  }
  app.post('/api/auth/login', async (request, reply) => {
    const now = Date.now();
    for (const [ip, value] of attempts) if (value.until <= now) attempts.delete(ip);
    const bucket = attempts.get(request.ip) ?? { until: now + 60_000, count: 0 };
    attempts.set(request.ip, bucket);
    if (++bucket.count > 30) return reply.code(429).send({ error: 'Try again in one minute' });
    let result = login(users, request.body as LoginRequest, secret);
    if(!result&&live&&options.api.verifyAccount){
      const {user}=await options.api.verifyAccount(request.body);
      if(user) result={token:signToken(user,secret),user};
    }
    if (!result) return reply.code(401).send({ error: 'invalid credentials' });
    if(live)result.user.permissions=result.user.permissions.filter(p=>!['plan:execute','simulator:run'].includes(p));
    return result;
  });

  app.get('/api/observations', async (request, reply) => {
    if (!requirePermission(request, reply, 'read')) return;
    if (!options.api.observations) return reply.code(503).send({ error: 'Metrics unavailable' });
    const observation = await options.api.observations();
    return {
      ...observation,
      mode,
      hits,
      misses,
      cache: cache.kind,
      cdc: events.kind,
      lag: events.lag,
      archive: events.kind === 'debezium' && !!process.env.MONGO_URL,
      clients: sockets.size,
      recent,
      integrations: {
        telemetryGateway: !live || process.env.TELEMETRY_API_KEY ? 'configured' : 'unconfigured',
        dispatchAdapter: live ? 'unavailable' : 'simulated',
        receiptAdapter: live ? 'unavailable' : 'simulated',
      },
    };
  });

  app.get('/api/audit', async (request, reply) => {
    const user = requirePermission(request, reply, 'audit:read');
    if (!user) return;
    return options.api.audit(actorOf(user));
  });

  if (!live) {
    app.post('/api/simulator/:name', async (request, reply) => {
      const user = requirePermission(request, reply, 'simulator:run');
      if (!user) return;
      const { name } = request.params as { name: string };
      if (!['normal','cold','stall','delay','shortage','failure','surge','hospital','compound','infeasible','reset','start','pause','resume','advance','speed-1','speed-2','speed-5'].includes(name))
        return reply.code(400).send({ error: 'Unknown scenario' });
      const actor = actorOf(user);
      return command(reply, async () => {
        if (name !== 'cold' && name !== 'stall') return options.api.scenario(name, actor);
        const s = await options.api.snapshot();
        const target = s.shipments.find((x) => x.reefer && ['in_transit', 'delayed'].includes(x.status));
        if (!target) throw new UpstreamError(409, 'No active refrigerated shipment');
        const result = await options.api.telemetry({ events: readings(target.id, s.now, name === 'stall') });
        await options.api.cycle(actor);
        return result;
      });
    });
  }

  app.get('/api/dashboard', async (request, reply) => {
    const payload = requirePermission(request, reply, 'read');
    if (!payload) return;
    const key = `bff:${mode}:dashboard:${payload.role}:${version}`;
    const cached = await cache.get(key);
    if (cached) {
      hits++;
      reply.header('x-cache', 'HIT').header('x-snapshot-version', String(version));
      return JSON.parse(cached) as NetworkSnapshot;
    }
    const generation = version;
    const snapshot = await options.api.snapshot();
    if(snapshot.mode&&snapshot.mode!==mode)return reply.code(503).send({error:'Wrong environment'});
    if (generation !== version) return options.api.snapshot();
    if (version === 0) version = snapshot.version;
    const fullKey = `bff:${mode}:dashboard:${payload.role}:${version}`;
    await cache.set(fullKey, JSON.stringify(snapshot), ttl);
    misses++;
    reply.header('x-cache', 'MISS').header('x-snapshot-version', String(version));
    return snapshot;
  });

  for (const [path, pick] of [
    ['/api/shipments', (s: NetworkSnapshot) => s.shipments],
    ['/api/inventory', (s: NetworkSnapshot) => s.holdings],
    ['/api/requirements', (s: NetworkSnapshot) => s.requirements],
    ['/api/plans', (s: NetworkSnapshot) => s.plans],
    [
      '/api/alerts',
      (s: NetworkSnapshot) => s.incidents.filter((i) => i.status !== 'resolved' && i.status !== 'closed_unverified'),
    ],
  ] as const) {
    app.get(path, async (request, reply) => {
      if (!requirePermission(request, reply, 'read')) return;
      const snapshot = await options.api.snapshot();
      if (snapshot.mode && snapshot.mode !== mode) return reply.code(503).send({ error: 'Wrong environment' });
      return pick(snapshot);
    });
  }

  app.get('/api/shipments/:id/telemetry', async (request, reply) => {
    if (!requirePermission(request, reply, 'read')) return;
    const snapshot = await options.api.snapshot();
    if (snapshot.mode && snapshot.mode !== mode) return reply.code(503).send({ error: 'Wrong environment' });
    const shipment = snapshot.shipments.find((s) => s.id === (request.params as { id: string }).id);
    if (!shipment) return reply.code(404).send({ error: 'unknown shipment' });
    return {
      shipmentId: shipment.id,
      temperatureC: shipment.temperatureC,
      lastPingAt: shipment.lastPingAt,
      status: shipment.status,
    };
  });

  app.post('/api/plans/:id/reserve', async (request, reply) => {
    const payload = requirePermission(request, reply, 'plan:authorize');
    if (!payload) return;
    return command(reply, () => options.api.reserve((request.params as { id: string }).id, actorOf(payload)));
  });

  app.post('/api/plans/:id/dispatch', async (request, reply) => {
    if (live) {
      const payload = authenticate(request, reply);
      if (!payload) return;
      if (!['dispatcher', 'supervisor', 'admin'].includes(payload.role))
        return reply.code(403).send({ error: 'missing permission plan:execute' });
      return reply.code(409).send({ error: 'Physical dispatch and receipt adapters are not configured' });
    }
    const payload = requirePermission(request, reply, 'plan:execute');
    if (!payload) return;
    return command(reply, () => options.api.dispatch((request.params as { id: string }).id, actorOf(payload)));
  });

  app.post('/api/plans/:id/authorize', async (request, reply) => {
    const payload = requirePermission(request, reply, 'plan:authorize');
    if (!payload) return;
    return command(reply, () => options.api.authorize((request.params as { id: string }).id, actorOf(payload)));
  });

  app.post('/api/plans/:id/execute', async (request, reply) => {
    if (live) {
      const payload = authenticate(request, reply);
      if (!payload) return;
      if (!['dispatcher', 'supervisor', 'admin'].includes(payload.role))
        return reply.code(403).send({ error: 'missing permission plan:execute' });
      return reply.code(409).send({ error: 'Physical dispatch and receipt adapters are not configured' });
    }
    const payload = requirePermission(request, reply, 'plan:execute');
    if (!payload) return;
    return command(reply, () =>
      options.api.execute(
        (request.params as { id: string }).id,
        actorOf(payload),
        (request.body ?? {}) as { partialQty?: number },
      ),
    );
  });

  app.post('/api/plans/:id/validate', async (request, reply) => {
    const payload = requirePermission(request, reply, 'plan:replan');
    if (!payload) return;
    return command(reply, () => options.api.validate((request.params as { id: string }).id, actorOf(payload)));
  });

  app.post('/api/plans/:id/replan', async (request, reply) => {
    const payload = requirePermission(request, reply, 'plan:replan');
    if (!payload) return;
    return command(reply, () => options.api.cycle(actorOf(payload)));
  });

  app.post('/api/alerts/:id/ack', async (request, reply) => {
    const payload = requirePermission(request, reply, 'alert:ack');
    if (!payload) return;
    return command(reply, () => options.api.acknowledge((request.params as { id: string }).id, actorOf(payload)));
  });

  async function command(reply: FastifyReply, run: () => Promise<unknown>): Promise<unknown> {
    try {
      const result = await run();
      version += 1;
      publish({ type: 'command.completed', version, payload: { at: new Date().toISOString() } });
      return result;
    } catch (error) {
      if (error instanceof UpstreamError)
        return reply.code(error.status).send({ error: error.message, upstream: error.body });
      throw error;
    }
  }

  const osrmCache = new Map<string, { ts: number; body: unknown }>();
  app.get('/osrm/route/v1/driving/:coords', async (request, reply) => {
    const { coords } = request.params as { coords: string };
    if (!/^-?\d+(?:\.\d+)?,-?\d+(?:\.\d+)?;-?\d+(?:\.\d+)?,-?\d+(?:\.\d+)?$/.test(coords)) {
      return reply.code(400).send({ error: 'Invalid coordinates' });
    }
    const hit = osrmCache.get(coords);
    if (hit && Date.now() - hit.ts < 3_600_000) return hit.body;
    try {
      const upstream = await fetch(
        `https://router.project-osrm.org/route/v1/driving/${coords}?overview=full&geometries=geojson&steps=true`,
        { signal: AbortSignal.timeout(4000), redirect: 'error' },
      );
      if (!upstream.ok) return reply.code(502).send({ error: 'Routing service unavailable' });
      const body = await upstream.json();
      if (osrmCache.size > 200) osrmCache.clear();
      osrmCache.set(coords, { ts: Date.now(), body });
      return body;
    } catch {
      return reply.code(502).send({ error: 'Routing service unreachable' });
    }
  });

  app.setErrorHandler((error, _request, reply) => {
    const status=(error as {statusCode?:number}).statusCode??500;
    if(status>=500)_request.log.error(error);
    reply.code(status).send({error:status>=500?'Service unavailable':(error as Error).message});
  });

  app.get('/ws', { websocket: true }, (socket, request) => {
    const token = (request.query as { token?: string }).token;
    const payload = token ? verifyToken(token, secret) : undefined;
    if (!payload) {
      socket.close(4401, 'authentication required');
      return;
    }
    if (!payload.permissions.includes('read')) {
      socket.close(4403, 'network access required');
      return;
    }
    const client = { socket, role: payload.role };
    sockets.add(client);
    socket.send(JSON.stringify({ type: 'hello', version, payload: { role: payload.role } }));
    const expiry = setTimeout(() => socket.close(4401, 'expired'), Math.max(0, payload.exp * 1000 - Date.now()));
    socket.on('close', () => {
      clearTimeout(expiry);
      sockets.delete(client);
    });
    socket.on('error', () => sockets.delete(client));
  });

  let closed = false;
  const close = async () => {
    if (closed) return;
    closed = true;
    await events.stop();
    await app.close();
  };

  await events.start(publish);
  return { app, version: () => version, close };
}
