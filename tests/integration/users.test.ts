import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { createPool } from '../../src/db/pool.js';
import { registerParticipant } from '../../src/services/identity.js';
import { testDatabaseUrl } from './helpers.js';
import { emptyIdentityTables, userCount } from './identity-helpers.js';

describe('users', () => {
  const pool = createPool(testDatabaseUrl());
  beforeAll(() => emptyIdentityTables(pool));
  afterAll(() => pool.end());

  test('F01-C02 concurrent signups with the same e-mail create one account', async () => {
    const input = { name: 'Ana', email: 'twin@example.com', password: 'pw' };
    const results = await Promise.all(Array.from({ length: 8 }, () => registerParticipant(pool, input)));
    expect(results.filter((result) => result.ok)).toHaveLength(1);
    expect(await userCount(pool)).toBe(1);
  });
});
