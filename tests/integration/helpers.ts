import { loadConfig } from '../../src/config.js';

/** Integration tests never run against application data. */
export function testDatabaseUrl(): string {
  const { databaseUrl } = loadConfig(process.env);
  if (!new URL(databaseUrl).pathname.endsWith('_test')) {
    throw new Error('integration tests require a *_test database (use npm run test:file)');
  }
  return databaseUrl;
}
