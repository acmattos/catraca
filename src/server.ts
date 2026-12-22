import { buildApp } from './app.js';
import { loadConfig } from './config.js';
import { runMigrations } from './db/migrate.js';
import { createPool } from './db/pool.js';
import { runSeed } from './db/seed.js';

const SHUTDOWN_TIMEOUT_MS = 8_000;

async function main(): Promise<void> {
  const config = loadConfig(process.env);
  const pool = createPool(config.databaseUrl);

  // The port only opens after the schema and the seed are in place.
  const applied = await runMigrations(pool);
  const steps = await runSeed(pool);

  const app = buildApp({ pool, logger: true });
  app.log.info({ applied, seedSteps: steps }, 'database ready');

  const shutdown = async (signal: NodeJS.Signals): Promise<void> => {
    app.log.info({ signal }, 'shutting down');
    setTimeout(() => process.exit(1), SHUTDOWN_TIMEOUT_MS).unref();
    await app.close();
    await pool.end();
    app.log.info('shutdown complete');
  };
  for (const signal of ['SIGTERM', 'SIGINT'] as const) {
    process.once(signal, () => void shutdown(signal));
  }

  await app.listen({ port: config.port, host: '0.0.0.0' });
}

main().catch((error: unknown) => {
  console.error(`startup error: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
});
