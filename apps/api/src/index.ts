import { validateRuntime } from '../../runtime.js';
import { keralaSimulationSnapshot } from '@sc/domain';
import { MemoryStore } from './memory-store.js';
import { buildServer } from './server.js';
import { createPgStore } from './pg-store.js';

if (!process.env.API_SERVICE_KEY || !process.env.TELEMETRY_API_KEY)
  throw new Error('Configure service and telemetry keys or use npm run dev');
const environment=validateRuntime('api');
const port = Number(process.env.API_PORT ?? 4400);
const host = process.env.API_HOST ?? '127.0.0.1';
const mode = process.env.STORE ?? (process.env.DATABASE_URL ? 'postgres' : 'memory');

const store =
  mode === 'postgres'
    ? await createPgStore(
        process.env.DATABASE_URL!,undefined,environment,
      )
    : new MemoryStore(keralaSimulationSnapshot());

const app = buildServer({ store, mode:environment, logger: true });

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
