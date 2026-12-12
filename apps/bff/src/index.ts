import { createClient } from 'redis';
import { existsSync } from 'node:fs';
import path from 'node:path';
import fastifyStatic from '@fastify/static';
import { buildBff } from './server.js';
import { HttpApiClient } from './upstream.js';
import { KafkaCdcPublisher, NoopPublisher } from './events.js';
import { MemoryCache, ResilientCache } from './cache.js';

const port = Number(process.env.BFF_PORT ?? 4401);
const events = process.env.KAFKA_BROKERS ? new KafkaCdcPublisher() : new NoopPublisher();
const redis = process.env.REDIS_URL
  ? createClient({ url: process.env.REDIS_URL, socket: { reconnectStrategy: false, connectTimeout: 1200 } })
  : undefined;
redis?.on('error', () => console.warn('Redis unavailable. Using local cache.'));
const cache = redis ? new ResilientCache(redis) : new MemoryCache();
const bff = await buildBff({ api: new HttpApiClient(), cache, events, logger: true });

const webDist = process.env.WEB_DIST ?? path.resolve('apps/web/dist');
if (existsSync(path.join(webDist, 'index.html'))) {
  await bff.app.register(fastifyStatic, { root: webDist, prefix: '/' });
  bff.app.setNotFoundHandler((request, reply) => {
    if (request.url.startsWith('/api') || request.url.startsWith('/ws')) {
      return reply.code(404).send({ error: 'not found' });
    }
    return reply.sendFile('index.html');
  });
  bff.app.log.info({ webDist }, 'serving web shell and microfrontends');
} else {
  bff.app.log.warn({ webDist }, 'web build missing; API and WebSocket only');
}

await bff.app.listen({ port, host: process.env.BFF_HOST ?? '127.0.0.1' });

const shutdown = async () => {
  await bff.close();
  if (redis?.isOpen) redis.destroy();
  process.exit(0);
};
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
