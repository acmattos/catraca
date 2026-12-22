import { pathToFileURL } from 'node:url';
import type { Pool, PoolClient } from 'pg';
import { loadConfig } from '../config.js';
import { createPool } from './pool.js';
import { withTransaction } from './tx.js';

/** A step must be idempotent (for example `INSERT ... ON CONFLICT DO NOTHING`). */
export type SeedStep = (client: PoolClient) => Promise<void>;

/** No data yet: the demo accounts belong to F01, which registers its step here. */
export const seedSteps: readonly SeedStep[] = [];

const SEED_LOCK = 4_210_002;

export async function runSeed(pool: Pool, steps: readonly SeedStep[] = seedSteps): Promise<number> {
  await withTransaction(pool, async (client) => {
    await client.query('SELECT pg_advisory_xact_lock($1)', [SEED_LOCK]);
    for (const step of steps) await step(client);
  });
  return steps.length;
}

// `npm run seed`
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const pool = createPool(loadConfig(process.env).databaseUrl);
  try {
    console.log(`seed: ${await runSeed(pool)} step(s) applied`);
  } finally {
    await pool.end();
  }
}
