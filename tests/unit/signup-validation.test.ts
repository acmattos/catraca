import { describe, expect, test } from 'vitest';
import { validateSignup } from '../../src/domain/identity/signup.js';
import { newId } from '../../src/domain/ids.js';

const valid = { name: ' Ana ', email: '  Ana@Example.COM ', password: ' secret ' };

describe('signup validation', () => {
  test('F01-C01 normalizes name and e-mail and keeps the password as typed', () => {
    expect(validateSignup(valid)).toEqual({
      ok: true,
      data: { name: 'Ana', email: 'ana@example.com', password: ' secret ' },
    });
  });

  test.each([
    { name: '' },
    { name: '   ' },
    { name: 'a\0b' },
    { name: undefined },
    { email: '' },
    { email: ['a@b.com', 'c@d.com'] },
    { email: 'no-at-sign' },
    { email: 'a@nodot' },
    { email: 'a b@example.com' },
    { email: 'a@@example.com' },
    { email: `${'a'.repeat(250)}@example.com` },
    { password: '' },
    { password: 123 },
  ])('F01-C02 rejects %j', (override) => {
    expect(validateSignup({ ...valid, ...override }).ok).toBe(false);
  });

  test.each(['ana@exemplo..com', 'ana@.exemplo.com', 'ana@exemplo.com.'])(
    'F01-C02 rejects an empty domain segment: %s',
    (email) => {
      expect(validateSignup({ ...valid, email })).toEqual({
        ok: false,
        message: 'Informe um e-mail válido.',
      });
    },
  );

  test.each([
    ['ana@exemplo.com', 'ana@exemplo.com'],
    ['ana@mail.exemplo.com.br', 'ana@mail.exemplo.com.br'],
    ['ana.maria+tag@ex-emplo.io', 'ana.maria+tag@ex-emplo.io'],
    ['  Ana@Exemplo.COM  ', 'ana@exemplo.com'],
  ])('F01-C01 accepts %j', (email, normalized) => {
    expect(validateSignup({ ...valid, email })).toMatchObject({
      ok: true,
      data: { email: normalized },
    });
  });

  test('builds prefixed ids with 12 random characters', () => {
    expect(newId('usr')).toMatch(/^usr_[a-z0-9]{12}$/);
    expect(newId('usr')).not.toBe(newId('usr'));
  });
});
