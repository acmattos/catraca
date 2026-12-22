import { expect, test } from 'vitest';
import { assertTestDatabaseName } from '../../src/db/test-databases.js';

test('only test databases can be recreated', () => {
  expect(assertTestDatabaseName('catraca_test')).toBe('catraca_test');
  expect(assertTestDatabaseName('catraca_e2e')).toBe('catraca_e2e');
  for (const name of ['catraca', 'postgres', 'test', 'catraca_test"; DROP DATABASE catraca; --']) {
    expect(() => assertTestDatabaseName(name)).toThrow(/not a test database/);
  }
});
