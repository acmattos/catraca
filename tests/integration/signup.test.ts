import { Writable } from 'node:stream';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { buildApp } from '../../src/app.js';
import { createPool } from '../../src/db/pool.js';
import { testDatabaseUrl } from './helpers.js';
import { emptyIdentityTables, loginSession, postForm, userCount } from './identity-helpers.js';

describe('signup', () => {
  const pool = createPool(testDatabaseUrl());
  const logs: string[] = [];
  const stream = new Writable({
    write(chunk, _encoding, done) {
      logs.push(String(chunk));
      done();
    },
  });
  const app = buildApp({ pool, logger: { level: 'trace', stream } });
  const role = async (email: string) => {
    const { rows } = await pool.query<{ role: string }>('SELECT role FROM users WHERE email = $1', [
      email,
    ]);
    return rows[0]?.role;
  };
  beforeAll(() => emptyIdentityTables(pool));
  afterAll(async () => {
    await app.close();
    await pool.end();
  });

  test('F01-C01 creates a participant that can log in', async () => {
    const response = await postForm(app, '/signup', {
      name: 'Nova Pessoa',
      email: ' New@Example.com ',
      password: 'secret-value',
    });
    expect(response.statusCode).toBe(303);
    expect(response.headers.location).toBe('/login');

    const session = await loginSession(app, 'NEW@example.com', 'secret-value');
    const account = await app.inject({ url: '/account', cookies: { catraca_session: session! } });
    expect(account.statusCode).toBe(200);
    expect(account.body).toContain('<dd data-field="role">participant</dd>');
    expect(account.body).toContain('<dd data-field="email">new@example.com</dd>');
  });

  test.each([
    ['empty name', { name: '', email: 'a@example.com', password: 'x' }],
    ['empty e-mail', { name: 'Ana', email: '', password: 'x' }],
    ['empty password', { name: 'Ana', email: 'b@example.com', password: '' }],
    ['malformed e-mail', { name: 'Ana', email: 'no-at-sign', password: 'x' }],
    ['e-mail already used', { name: 'Ana', email: 'New@example.com', password: 'x' }],
    ['missing fields', {}],
  ])('F01-C02 rejects %s with 422 and creates nothing', async (_case, fields) => {
    const before = await userCount(pool);
    const response = await postForm(app, '/signup', fields as Record<string, string>);
    expect(response.statusCode).toBe(422);
    expect(response.body).toContain('role="alert"');
    expect(response.body).toContain('action="/signup"');
    expect(await userCount(pool)).toBe(before);
  });

  test.each(['ana@exemplo..com', 'ana@.exemplo.com', 'ana@exemplo.com.'])(
    'F01-C02 rejects the empty domain segment in %s and creates nothing',
    async (email) => {
      const before = await userCount(pool);
      const response = await postForm(app, '/signup', { name: 'Ana', email, password: 'x' });
      expect(response.statusCode).toBe(422);
      expect(response.body).toContain('Informe um e-mail válido.');
      expect(await userCount(pool)).toBe(before);
    },
  );

  test('F01-C01 still accepts a valid address with subdomains, normalized', async () => {
    const before = await userCount(pool);
    const response = await postForm(app, '/signup', {
      name: 'Ana',
      email: ' Ana@Mail.Exemplo.com.br ',
      password: 'x',
    });
    expect(response.statusCode).toBe(303);
    expect(await userCount(pool)).toBe(before + 1);
    expect(await role('ana@mail.exemplo.com.br')).toBe('participant');
  });

  test('F01-C02 rejects a request without a body', async () => {
    expect((await app.inject({ method: 'POST', url: '/signup' })).statusCode).toBe(422);
  });

  test('F01-C05 ignores a submitted role', async () => {
    const response = await postForm(app, '/signup', {
      name: 'X',
      email: 'role@example.com',
      password: 'pw',
      role: 'organizer',
    });
    expect(response.statusCode).toBe(303);
    expect(await role('role@example.com')).toBe('participant');
  });

  test('F01-C05 offers no role field', async () => {
    const response = await app.inject('/signup');
    expect(response.statusCode).toBe(200);
    expect(response.body).not.toContain('name="role"');
  });

  test('escapes what it puts back into the form and never echoes the password', async () => {
    const response = await postForm(app, '/signup', {
      name: '"><script>alert(1)</script>',
      email: 'bad',
      password: 'do-not-echo',
    });
    expect(response.body).not.toContain('<script>');
    expect(response.body).toContain('&lt;script&gt;');
    expect(response.body).not.toContain('do-not-echo');
  });

  test('F01-C08 keeps passwords out of the database and the logs', async () => {
    await postForm(app, '/signup', {
      name: 'Hash',
      email: 'hash@example.com',
      password: 'plain-marker-123',
    });
    await loginSession(app, 'hash@example.com', 'plain-marker-123');
    await loginSession(app, 'hash@example.com', 'wrong-marker-456');

    const { rows } = await pool.query<{ row: string }>('SELECT users::text AS row FROM users');
    expect(rows.map((r) => r.row).join()).not.toContain('plain-marker-123');
    expect(logs.join('')).toContain('/login');
    expect(logs.join('')).not.toMatch(/plain-marker|wrong-marker/);
  });
});
