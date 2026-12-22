import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeEach, describe, expect, test } from 'vitest';
import { runMigrations } from '../../src/db/migrate.js';
import { createPool } from '../../src/db/pool.js';
import { testDatabaseUrl } from './helpers.js';

describe('runMigrations', () => {
  // A private schema: the other files keep their tables in `public`.
  const url = new URL(testDatabaseUrl());
  url.searchParams.set('options', '-c search_path=migration_test');
  const pool = createPool(url.href);
  const resetSchema = () =>
    pool.query('DROP SCHEMA IF EXISTS migration_test CASCADE; CREATE SCHEMA migration_test');
  let dir: string;
  const tables = async () => {
    const { rows } = await pool.query<{ tablename: string }>(
      `SELECT tablename FROM pg_tables
        WHERE schemaname = 'migration_test' AND tablename LIKE 'fixture_%' ORDER BY 1`,
    );
    return rows.map((row) => row.tablename);
  };

  beforeEach(async () => {
    await resetSchema();
    if (dir) await rm(dir, { recursive: true });
    dir = await mkdtemp(join(tmpdir(), 'migrations-'));
    await writeFile(join(dir, '002_b.sql'), 'CREATE TABLE fixture_b (a_id int REFERENCES fixture_a);');
    await writeFile(join(dir, '001_a.sql'), 'CREATE TABLE fixture_a (id int PRIMARY KEY);');
  });
  afterAll(async () => {
    await pool.query('DROP SCHEMA migration_test CASCADE');
    await pool.end();
    await rm(dir, { recursive: true });
  });

  test('applies pending files in name order, once', async () => {
    expect(await runMigrations(pool, dir)).toEqual(['001_a.sql', '002_b.sql']);
    expect(await runMigrations(pool, dir)).toEqual([]);
    expect(await tables()).toEqual(['fixture_a', 'fixture_b']);
  });

  test('applies each file once under concurrent startups', async () => {
    const runs = await Promise.all([1, 2, 3, 4].map(() => runMigrations(pool, dir)));
    expect(runs.flat().sort()).toEqual(['001_a.sql', '002_b.sql']);
  });

  test('rolls back the whole batch on error', async () => {
    await writeFile(join(dir, '003_broken.sql'), 'CREATE TABLE fixture_a (id int);');
    await expect(runMigrations(pool, dir)).rejects.toThrow(/already exists/);
    expect(await tables()).toEqual([]);
  });

  test('accepts the repository migrations folder', async () => {
    await expect(runMigrations(pool)).resolves.toBeInstanceOf(Array);
    await expect(runMigrations(pool)).resolves.toEqual([]);
  });
});
