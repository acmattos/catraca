import { loadConfig } from '../config.js';
import { assertTestDatabaseName, recreateTestDatabase } from './test-databases.js';

// Used by `npm run gates` and `npm run test:file` inside the test container.
const { databaseUrl } = loadConfig(process.env);
const names = process.argv.slice(2).map(assertTestDatabaseName);
if (names.length === 0) throw new Error('usage: reset-test-databases <name>...');

for (const name of names) {
  await recreateTestDatabase(databaseUrl, name);
  console.log(`test database recreated: ${name}`);
}
