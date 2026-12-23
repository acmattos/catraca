import type { InjectOptions } from 'fastify';
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest';
import { buildApp } from '../../src/app.js';
import { loadConfig } from '../../src/config.js';
import { createPool } from '../../src/db/pool.js';
import { seededAccounts, sessions } from './events-helpers.js';
import { testDatabaseUrl } from './helpers.js';
import { postForm } from './identity-helpers.js';

// The partner API never looks at the web session; the site still does.
describe('partner API and the web session', () => {
  const key = loadConfig(process.env).partnerApiKey;
  const pool = createPool(testDatabaseUrl());
  const app = buildApp({ pool });
  let cookies: Record<string, string>;

  const routes: InjectOptions[] = [
    { method: 'GET', url: '/api/partner/events' },
    {
      method: 'POST',
      url: '/api/partner/events/nope/purchases',
      headers: { 'content-type': 'application/json' },
      payload: '{',
    },
    { method: 'GET', url: '/api/partner/tickets/nope' },
  ];
  const badKeys: [string, Record<string, string>][] = [
    ['no key', {}],
    ['an invalid key', { 'x-api-key': 'wrong' }],
  ];

  /** Runs the request and counts the statements that read the sessions table. */
  async function withSessionReads(options: InjectOptions) {
    const spy = vi.spyOn(pool, 'query');
    try {
      const response = await app.inject(options);
      const reads = spy.mock.calls.filter(([sql]) => /\bsessions\b/.test(String(sql))).length;
      return { response, reads };
    } finally {
      spy.mockRestore();
    }
  }

  beforeAll(async () => {
    await seededAccounts(pool);
    cookies = { catraca_session: (await sessions(app)).a };
  });
  afterAll(async () => {
    await app.close();
    await pool.end();
  });

  test.each(badKeys)(
    'F04-C01 with a session cookie and %s the three routes answer 401',
    async (_case, headers) => {
      for (const route of routes) {
        const { response, reads } = await withSessionReads({
          ...route,
          cookies,
          headers: { ...route.headers, ...headers },
        });
        expect([response.statusCode, response.json()]).toEqual([401, { error: 'unauthorized' }]);
        expect(reads).toBe(0);
      }
    },
  );

  test.each(badKeys)(
    'F04-C01 with the database down, a session cookie and %s, the answer is still 401',
    async (_case, headers) => {
      const ended = createPool(testDatabaseUrl());
      await ended.end();
      const throwing = createPool(testDatabaseUrl());
      vi.spyOn(throwing, 'query').mockImplementation(() => {
        throw new Error('database unavailable');
      });
      for (const broken of [ended, throwing]) {
        const brokenApp = buildApp({ pool: broken });
        for (const route of routes) {
          const response = await brokenApp.inject({
            ...route,
            cookies,
            headers: { ...route.headers, ...headers },
          });
          expect([response.statusCode, response.json()]).toEqual([401, { error: 'unauthorized' }]);
        }
        await brokenApp.close();
      }
      await throwing.end();
    },
  );

  test.each([
    '/api/partner',
    '/api/partner/',
    '/api/partner/unknown',
    '/api/partner/events?x=/account',
    '/api/%70artner/events',
    '/api/partner/%65vents',
  ])('F04-C01 the session is not read for %s', async (url) => {
    const { reads } = await withSessionReads({ url, cookies });
    expect(reads).toBe(0);
  });

  test.each([
    '/api/partnerx',
    '/api/partner-x/events',
    '/api',
    '//api/partner/events',
    '/api//partner/events',
    '/API/partner/events',
    '/api%2Fpartner/events',
    '/account?next=/api/partner/',
  ])('the session is still read for %s', async (url) => {
    const { reads } = await withSessionReads({ url, cookies });
    expect(reads).toBe(1);
  });

  test('the site still logs in and protects its pages with the session', async () => {
    const login = await postForm(app, '/login', {
      email: 'participant@catraca.test',
      password: 'participant-password',
    });
    expect(login.statusCode).toBe(303);
    const session = login.cookies.find((cookie) => cookie.name === 'catraca_session')!.value;

    const page = await withSessionReads({ url: '/account', cookies: { catraca_session: session } });
    expect([page.response.statusCode, page.reads]).toEqual([200, 1]);
    expect((await app.inject({ url: '/account' })).headers.location).toBe('/login');
  });
});
