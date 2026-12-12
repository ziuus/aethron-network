import { demoSnapshot } from '@sc/domain';
import { MemoryStore } from './memory-store.js';
import { buildServer } from './server.js';
import { createPgStore } from './pg-store.js';

const port = Number(process.env.API_PORT ?? 4000);
const host = process.env.API_HOST ?? '0.0.0.0';
const mode = process.env.STORE ?? (process.env.DATABASE_URL ? 'postgres' : 'memory');

const store = mode === 'postgres'
  ? await createPgStore(process.env.DATABASE_URL ?? 'postgres://sc:sc@localhost:5432/supplychain')
  : new MemoryStore(demoSnapshot());

const app = buildServer({ store, logger: true });

const shutdown = async (signal: string) => {
  app.log.info({ signal }, 'shutting down');
  await app.close();
  await store.close();
  process.exit(0);
};
process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));

await app.listen({ port, host });
app.log.info({ port, store: store.kind }, 'authoritative API listening');
