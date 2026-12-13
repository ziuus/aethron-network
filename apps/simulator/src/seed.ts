/**
 * Seed the authoritative ledger with the demo network. Use only against a fresh dev database.
 * Production-like data arrives through the normal ingestion path; this is an explicit simulation boundary.
 */
import { keralaSimulationSnapshot } from '@sc/domain';
import { createPgStore } from '../../api/src/pg-store.js';

const connectionString = process.env.DATABASE_URL ?? 'postgres://sc:sc@localhost:5432/supplychain';
const store = await createPgStore(connectionString);
try {
  if ((await store.loadSnapshot()).locations.length)
    throw new Error('Use an empty demo database. Existing data preserved.');
  await store.seed(keralaSimulationSnapshot());
  const snapshot = await store.loadSnapshot();
  console.log(
    `seeded demo network: ${snapshot.locations.length} locations, ${snapshot.requirements.length} requirements, ${snapshot.batches.length} batches`,
  );
} finally {
  await store.close();
}
