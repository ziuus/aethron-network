import { readings } from '../../simulator/src/readings.js';
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify';
import cors from '@fastify/cors';
import websocket from '@fastify/websocket';
import type { LoginRequest, NetworkSnapshot, Permission, Role, TokenPayload } from '@sc/contracts';
import { login, userStore, verifyToken, type UserRecord } from './auth.js';
import { MemoryCache, type Cache } from './cache.js';
import { NoopPublisher, type EventPublisher, type PushedEvent } from './events.js';
import type { ApiClient } from './upstream.js';
import { UpstreamError } from './upstream.js';

export interface BffOptions {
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
  const secret = options.secret ?? process.env.JWT_SECRET ?? 'dev-only-secret-change-me';
  if (secret === 'dev-only-secret-change-me' && process.env.NODE_ENV === 'production') {
    throw new Error('JWT_SECRET is required in production');
  }
  if (process.env.NODE_ENV === 'production' && !process.env.BFF_USERS && !options.users)
    throw new Error('BFF_USERS required');
  const users = options.users ?? userStore();
  const cache = options.cache ?? new MemoryCache();
  const events: EventPublisher = options.events ?? new NoopPublisher();
  const ttl = options.dashboardTtlSeconds ?? 5;

  const app = Fastify({ logger: options.logger ? { redact: ['req.url', 'req.headers.authorization'] } : false });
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

  app.get('/health', async () => ({
    status: 'ok',
    cache: cache.kind,
    cdc: events.kind,
    lastObservedLag: events.lag,
    version,
  }));

  const attempts = new Map<string, { until: number; count: number }>();
  app.get('/api/auth/options', async () => ({
    demo: process.env.NODE_ENV !== 'production' && !options.users && !process.env.BFF_USERS,
  }));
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
  app.post('/api/auth/login', async (request, reply) => {
    const now = Date.now();
    for (const [ip, value] of attempts) if (value.until <= now) attempts.delete(ip);
    const bucket = attempts.get(request.ip) ?? { until: now + 60_000, count: 0 };
    attempts.set(request.ip, bucket);
    if (++bucket.count > 30) return reply.code(429).send({ error: 'Try again in one minute' });
    const result = login(users, request.body as LoginRequest, secret);
    if (!result) return reply.code(401).send({ error: 'invalid credentials' });
    return result;
  });

  app.get('/api/observations', async (request, reply) => {
    if (!requirePermission(request, reply, 'read')) return;
    if (!options.api.observations) return reply.code(503).send({ error: 'Metrics unavailable' });
    const observation = await options.api.observations();
    return {
      ...observation,
      hits,
      misses,
      cache: cache.kind,
      cdc: events.kind,
      lag: events.lag,
      archive: events.kind === 'debezium' && !!process.env.MONGO_URL,
      clients: sockets.size,
      recent,
    };
  });

  app.get('/api/audit', async (request, reply) => {
    const user = requirePermission(request, reply, 'audit:read');
    if (!user) return;
    return options.api.audit(actorOf(user));
  });

  if (process.env.NODE_ENV !== 'production') {
    app.post('/api/simulator/:name', async (request, reply) => {
      const user = requirePermission(request, reply, 'simulator:run');
      if (!user) return;
      const { name } = request.params as { name: string };
      if (!['cold', 'stall', 'compound', 'reset'].includes(name))
        return reply.code(400).send({ error: 'Unknown scenario' });
      const actor = actorOf(user);
      return command(reply, async () => {
        if (name === 'compound' || name === 'reset') return options.api.scenario(name, actor);
        const s = await options.api.snapshot();
        const target = s.shipments.find((x) => x.reefer && x.status === 'in_transit');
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
    const key = `bff:dashboard:${payload.role}:${version}`;
    const cached = await cache.get(key);
    if (cached) {
      hits++;
      reply.header('x-cache', 'HIT').header('x-snapshot-version', String(version));
      return JSON.parse(cached) as NetworkSnapshot;
    }
    const generation = version;
    const snapshot = await options.api.snapshot();
    if (generation !== version) return options.api.snapshot();
    if (version === 0) version = snapshot.version;
    const fullKey = `bff:dashboard:${payload.role}:${version}`;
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
      return pick(snapshot);
    });
  }

  app.get('/api/shipments/:id/telemetry', async (request, reply) => {
    if (!requirePermission(request, reply, 'read')) return;
    const snapshot = await options.api.snapshot();
    const shipment = snapshot.shipments.find((s) => s.id === (request.params as { id: string }).id);
    if (!shipment) return reply.code(404).send({ error: 'unknown shipment' });
    return {
      shipmentId: shipment.id,
      temperatureC: shipment.temperatureC,
      lastPingAt: shipment.lastPingAt,
      status: shipment.status,
    };
  });

  for (const action of ['reserve', 'dispatch'] as const) {
    app.post(`/api/plans/:id/${action}`, async (request, reply) => {
      const payload = requirePermission(request, reply, action === 'reserve' ? 'plan:authorize' : 'plan:execute');
      if (!payload) return;
      return command(reply, () => options.api[action]((request.params as { id: string }).id, actorOf(payload)));
    });
  }

  app.post('/api/plans/:id/authorize', async (request, reply) => {
    const payload = requirePermission(request, reply, 'plan:authorize');
    if (!payload) return;
    return command(reply, () => options.api.authorize((request.params as { id: string }).id, actorOf(payload)));
  });

  app.post('/api/plans/:id/execute', async (request, reply) => {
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

  app.setErrorHandler((error, _request, reply) => {
    reply.code((error as { statusCode?: number }).statusCode ?? 500).send({ error: (error as Error).message });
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
