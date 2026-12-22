import { afterAll, describe, expect, test } from 'vitest';
import { buildApp } from '../../src/app.js';
import { createPool } from '../../src/db/pool.js';
import { testDatabaseUrl } from './helpers.js';

describe('GET /health', () => {
  const pools: Array<ReturnType<typeof createPool>> = [];
  const appWith = (url: string) => {
    const pool = createPool(url);
    pools.push(pool);
    return buildApp({ pool });
  };
  afterAll(() => Promise.all(pools.map((pool) => pool.end())));

  test('answers 200 with a reachable database', async () => {
    const response = await appWith(testDatabaseUrl()).inject('/health');
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ status: 'ok' });
  });

  test('answers 503 when the database is unreachable', async () => {
    const url = new URL(testDatabaseUrl());
    url.port = '1';
    const response = await appWith(url.href).inject('/health');
    expect(response.statusCode).toBe(503);
    expect(response.json()).toEqual({ status: 'unavailable' });
  });
});
