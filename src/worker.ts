import { setTimeout as sleep } from 'node:timers/promises';
import { loadConfig } from './config.js';
import { createPool } from './db/pool.js';
import { processDueJobs } from './services/payments.js';

const CYCLE_MS = 200;

async function main(): Promise<void> {
  const pool = createPool(loadConfig(process.env).databaseUrl);
  const stop = new AbortController();
  for (const signal of ['SIGTERM', 'SIGINT'] as const) {
    process.once(signal, () => stop.abort());
  }

  console.log('payment worker started');
  // The jobs live in the database: after a restart the overdue ones are simply due.
  while (!stop.signal.aborted) {
    try {
      for (const { ticketId, result } of await processDueJobs(pool)) {
        console.log(`payment job ${ticketId}: ${result}`);
      }
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      console.error(`payment cycle failed: ${reason}`);
    }
    await sleep(CYCLE_MS, undefined, { signal: stop.signal }).catch(() => {});
  }
  await pool.end();
  console.log('payment worker stopped');
}

main().catch((error: unknown) => {
  console.error(`startup error: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
});
