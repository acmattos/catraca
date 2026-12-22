import pg from 'pg';

/** Guard for destructive test setup: only `*_test` and `*_e2e` databases qualify. */
export function assertTestDatabaseName(name: string): string {
  if (!/^[a-z][a-z0-9_]*_(test|e2e)$/.test(name)) {
    throw new Error(`refusing to recreate "${name}": not a test database`);
  }
  return name;
}

/** Drops and creates an empty test database on the server of `serverUrl`. */
export async function recreateTestDatabase(serverUrl: string, name: string): Promise<void> {
  const database = assertTestDatabaseName(name);
  const url = new URL(serverUrl);
  url.pathname = '/postgres';
  const client = new pg.Client({ connectionString: url.href });
  await client.connect();
  try {
    await client.query(`DROP DATABASE IF EXISTS "${database}" WITH (FORCE)`);
    await client.query(`CREATE DATABASE "${database}"`);
  } finally {
    await client.end();
  }
}
