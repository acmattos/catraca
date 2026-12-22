import { describe, expect, test } from 'vitest';
import { hashPassword, verifyPassword } from '../../src/domain/identity/password.js';

describe('password hashing', () => {
  test('F01-C08 stores a salted scrypt hash, never the password', async () => {
    const first = await hashPassword('correct horse');
    const second = await hashPassword('correct horse');
    expect(first).toMatch(/^scrypt\$[0-9a-f]{32}\$[0-9a-f]{128}$/);
    expect(first).not.toContain('correct horse');
    expect(second).not.toBe(first);
  });

  test('F01-C03 verifies only the original password', async () => {
    const stored = await hashPassword('correct horse');
    expect(await verifyPassword('correct horse', stored)).toBe(true);
    expect(await verifyPassword('correct horse ', stored)).toBe(false);
    expect(await verifyPassword('', stored)).toBe(false);
  });

  test('rejects a malformed stored value', async () => {
    for (const stored of ['', 'plain', 'scrypt$00$', 'scrypt$00$abcd', 'md5$00$00']) {
      expect(await verifyPassword('x', stored)).toBe(false);
    }
  });
});
