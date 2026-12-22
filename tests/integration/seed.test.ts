import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { createPool } from '../../src/db/pool.js';
import { runSeed, type SeedStep } from '../../src/db/seed.js';
import { emptyIdentityTables } from './identity-helpers.js';
import { testDatabaseUrl } from './helpers.js';

describe('runSeed', () => {
  const pool = createPool(testDatabaseUrl());
  const insert: SeedStep = async (client) => {
    await client.query("INSERT INTO fixture_seed VALUES ('a') ON CONFLICT DO NOTHING");
  };
  const count = async () => {
    const { rows } = await pool.query<{ n: number }>('SELECT count(*)::int AS n FROM fixture_seed');
    return rows[0]?.n;
  };

  beforeAll(async () => {
    await pool.query('DROP TABLE IF EXISTS fixture_seed');
    await pool.query('CREATE TABLE fixture_seed (id text PRIMARY KEY)');
  });
  afterAll(async () => {
    await pool.query('DROP TABLE fixture_seed');
    await pool.end();
  });

  test('F01-C06 creates the three accounts once, however often it runs', async () => {
    await emptyIdentityTables(pool);
    await runSeed(pool);
    const accounts = async () => {
      const { rows } = await pool.query('SELECT id, email, role FROM users ORDER BY email');
      return rows;
    };
    const first = await accounts();
    await runSeed(pool);
    await Promise.all([runSeed(pool), runSeed(pool)]);
    expect(await accounts()).toEqual(first);
    expect(first.map(({ email, role }) => `${email} ${role}`)).toEqual([
      'organizer.a@catraca.test organizer',
      'organizer.b@catraca.test organizer',
      'participant@catraca.test participant',
    ]);
  });

  test('rolls back every step when one of them throws', async () => {
    const broken: SeedStep = async () => {
      throw new Error('broken step');
    };
    await expect(runSeed(pool, [insert, broken])).rejects.toThrow('broken step');
    expect(await count()).toBe(0);
  });

  test('can run repeatedly and concurrently without duplicates', async () => {
    await runSeed(pool, [insert]);
    await Promise.all([runSeed(pool, [insert]), runSeed(pool, [insert])]);
    expect(await count()).toBe(1);
  });
});
