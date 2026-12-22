import { createHash } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { buildApp } from '../../src/app.js';
import { createPool } from '../../src/db/pool.js';
import { runSeed } from '../../src/db/seed.js';
import { testDatabaseUrl } from './helpers.js';
import { emptyIdentityTables, loginSession, postForm } from './identity-helpers.js';

describe('session, login, logout and roles', () => {
  const pool = createPool(testDatabaseUrl());
  const app = buildApp({ pool });
  const get = (url: string, session?: string) =>
    app.inject({ url, cookies: session ? { catraca_session: session } : {} });
  const organizer = () => loginSession(app, 'organizer.a@catraca.test', 'organizer-a-password');
  const participant = () => loginSession(app, 'participant@catraca.test', 'participant-password');

  beforeAll(async () => {
    await emptyIdentityTables(pool);
    await runSeed(pool);
  });
  afterAll(async () => {
    await app.close();
    await pool.end();
  });

  test('F01-C03 correct credentials open a session and redirect by role', async () => {
    const response = await postForm(app, '/login', {
      email: 'participant@catraca.test',
      password: 'participant-password',
    });
    expect(response.statusCode).toBe(303);
    expect(response.headers.location).toBe('/account');
    const cookie = response.cookies.find((c) => c.name === 'catraca_session')!;
    expect(cookie).toMatchObject({ httpOnly: true, sameSite: 'Lax', path: '/', maxAge: 604800 });
    expect(cookie.secure).toBeUndefined();

    const { rows } = await pool.query<{ token_hash: string }>('SELECT token_hash FROM sessions');
    expect(rows.map((r) => r.token_hash)).toContain(
      createHash('sha256').update(cookie.value).digest('hex'),
    );
    expect(rows.map((r) => r.token_hash)).not.toContain(cookie.value);

    const asOrganizer = await postForm(app, '/login', {
      email: 'organizer.b@catraca.test',
      password: 'organizer-b-password',
    });
    expect(asOrganizer.headers.location).toBe('/organizer');
  });

  test.each([
    ['wrong password', 'participant@catraca.test', 'wrong'],
    ['unknown e-mail', 'ghost@example.com', 'wrong'],
    ['empty fields', '', ''],
  ])('F01-C03 rejects %s with 401 and no cookie', async (_case, email, password) => {
    const response = await postForm(app, '/login', { email, password });
    expect(response.statusCode).toBe(401);
    expect(response.body).toContain('E-mail ou senha inválidos');
    expect(response.headers['set-cookie']).toBeUndefined();
  });

  test('F01-C04 logout ends the session on the server', async () => {
    const session = await participant();
    expect((await get('/account', session)).statusCode).toBe(200);

    const response = await postForm(app, '/logout', {}, session);
    expect(response.statusCode).toBe(303);
    expect(response.headers.location).toBe('/');
    expect(response.cookies.find((c) => c.name === 'catraca_session')?.value).toBe('');

    const replay = await get('/account', session);
    expect(replay.statusCode).toBe(303);
    expect(replay.headers.location).toBe('/login');
  });

  test('F01-C04 logout without a session or without a body still redirects', async () => {
    const response = await app.inject({ method: 'POST', url: '/logout' });
    expect(response.statusCode).toBe(303);
  });

  test('F01-C04 an expired or forged session is not accepted', async () => {
    const session = await participant();
    await pool.query("UPDATE sessions SET expires_at = clock_timestamp() - interval '1 second'");
    expect((await get('/account', session)).statusCode).toBe(303);
    expect((await get('/account', 'forged-token')).statusCode).toBe(303);
  });

  test('F01-C07 only organizers enter the organizer area', async () => {
    const allowed = await get('/organizer', await organizer());
    expect(allowed.statusCode).toBe(200);
    expect(allowed.body).toContain('Área do organizador');

    const forbidden = await get('/organizer', await participant());
    expect(forbidden.statusCode).toBe(403);
    expect(forbidden.body).not.toContain('Você entrou como');

    const visitor = await get('/organizer');
    expect(visitor.statusCode).toBe(303);
    expect(visitor.headers.location).toBe('/login');
  });

  test('F01-C06 the three seed accounts can log in', async () => {
    expect(await organizer()).toBeDefined();
    expect(await loginSession(app, 'organizer.b@catraca.test', 'organizer-b-password')).toBeDefined();
    expect(await participant()).toBeDefined();
  });

  test('answers an unexpected failure with a generic page', async () => {
    const url = new URL(testDatabaseUrl());
    url.port = '1';
    const broken = createPool(url.href);
    const response = await postForm(buildApp({ pool: broken }), '/login', {
      email: 'participant@catraca.test',
      password: 'participant-password',
    });
    await broken.end();
    expect(response.statusCode).toBe(500);
    expect(response.body).toContain('Erro inesperado');
    expect(response.body).not.toContain('ECONNREFUSED');
  });
});
