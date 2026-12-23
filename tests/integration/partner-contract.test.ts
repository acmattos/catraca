import { Writable } from 'node:stream';
import type { InjectOptions } from 'fastify';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { buildApp } from '../../src/app.js';
import { loadConfig } from '../../src/config.js';
import { createPool } from '../../src/db/pool.js';
import { purchaseTicket } from '../../src/services/purchase.js';
import { seededAccounts, sessions } from './events-helpers.js';
import { testDatabaseUrl } from './helpers.js';
import { card, publishedEventOf, ticketRows, userId } from './tickets-helpers.js';

// F04-S01: authentication and error precedence. A request that passes the key and the body
// for an unknown event is answered by the next step, the event.
describe('partner API contract', () => {
  const key = loadConfig(process.env).partnerApiKey;
  const pool = createPool(testDatabaseUrl());
  let log = '';
  const stream = new Writable({
    write(chunk, _encoding, done) {
      log += String(chunk);
      done();
    },
  });
  const app = buildApp({ pool, logger: { level: 'trace', stream } });

  const unauthorized = [401, { error: 'unauthorized' }];
  const invalid = [422, { error: 'invalid_request' }];
  const unknownEvent = [404, { error: 'event_not_available' }];

  const routes = (id: string): InjectOptions[] => [
    { method: 'GET', url: '/api/partner/events' },
    { method: 'POST', url: `/api/partner/events/${id}/purchases` },
    { method: 'GET', url: `/api/partner/tickets/${id}` },
  ];

  async function answer(options: InjectOptions) {
    const response = await app.inject(options);
    return [response.statusCode, response.json()];
  }

  const goodBody = JSON.stringify({ buyerEmail: 'ana@example.com', cardNumber: card('0001') });

  function post(
    id: string,
    payload: string,
    headers: Record<string, string> = { 'content-type': 'application/json' },
    apiKey: string | null = key,
  ) {
    return answer({
      method: 'POST',
      url: `/api/partner/events/${id}/purchases`,
      headers: apiKey === null ? headers : { ...headers, 'x-api-key': apiKey },
      payload,
    });
  }

  const invalidBodies: [string, string, Record<string, string>?][] = [
    ['malformed JSON', '{'],
    ['empty body', ''],
    ['no body and no content type', '', {}],
    ['body without content type', goodBody, {}],
    ['form content type', 'buyerEmail=a%40b.co', { 'content-type': 'application/x-www-form-urlencoded' }],
    ['text content type', goodBody, { 'content-type': 'text/plain' }],
    ['too large', JSON.stringify({ buyerEmail: 'a'.repeat(2 * 1024 * 1024) })],
    ['prototype key', '{"__proto__":{}}'],
    ['array', '[]'],
    ['null', 'null'],
    ['string', '"x"'],
    ['missing buyerEmail', JSON.stringify({ cardNumber: card('0001') })],
    ['numeric buyerEmail', JSON.stringify({ buyerEmail: 1, cardNumber: card('0001') })],
    ['bad buyerEmail', JSON.stringify({ buyerEmail: 'mal', cardNumber: card('0001') })],
    [
      'buyerEmail over 254',
      JSON.stringify({ buyerEmail: `${'a'.repeat(249)}@b.com`, cardNumber: card('0001') }),
    ],
    [
      'empty domain segment',
      JSON.stringify({ buyerEmail: 'ana@exemplo..com', cardNumber: card('0001') }),
    ],
    [
      'leading dot in the domain',
      JSON.stringify({ buyerEmail: 'ana@.exemplo.com', cardNumber: card('0001') }),
    ],
    [
      'trailing dot in the domain',
      JSON.stringify({ buyerEmail: 'ana@exemplo.com.', cardNumber: card('0001') }),
    ],
    [
      'NUL in the local part',
      JSON.stringify({ buyerEmail: 'an\u0000a@exemplo.com', cardNumber: card('0001') }),
    ],
    [
      'NUL in the domain',
      JSON.stringify({ buyerEmail: 'ana@exem\u0000plo.com', cardNumber: card('0001') }),
    ],
    [
      'trailing NUL',
      JSON.stringify({ buyerEmail: 'ana@exemplo.com\u0000', cardNumber: card('0001') }),
    ],
    [
      'control character U+0001',
      JSON.stringify({ buyerEmail: 'ana\u0001@exemplo.com', cardNumber: card('0001') }),
    ],
    [
      'control character U+007F',
      JSON.stringify({ buyerEmail: 'ana@exemplo\u007f.com', cardNumber: card('0001') }),
    ],
    [
      'control character U+0085',
      JSON.stringify({ buyerEmail: 'ana@exemplo.com\u0085', cardNumber: card('0001') }),
    ],
    [
      'leading space',
      JSON.stringify({ buyerEmail: ' ana@exemplo.com', cardNumber: card('0001') }),
    ],
    [
      'trailing newline',
      JSON.stringify({ buyerEmail: 'ana@exemplo.com\n', cardNumber: card('0001') }),
    ],
    ['missing cardNumber', '{"buyerEmail":"a@example.com"}'],
    ['short cardNumber', '{"buyerEmail":"a@example.com","cardNumber":"123"}'],
    ['numeric cardNumber', '{"buyerEmail":"a@example.com","cardNumber":4000000000000001}'],
  ];

  let cookie: string;
  let soldOut: string;

  beforeAll(async () => {
    await seededAccounts(pool);
    cookie = (await sessions(app)).a;
    soldOut = await publishedEventOf(pool, await userId(pool, 'organizer.a'), { capacity: '1' });
    await purchaseTicket(pool, {
      eventId: soldOut,
      buyer: { channel: 'partner', email: 'first@example.com' },
      cardNumber: card('0001'),
    });
  });
  afterAll(async () => {
    await app.close();
    await pool.end();
  });

  test.each<[string, Record<string, string>]>([
    ['no key', {}],
    ['an empty key', { 'x-api-key': '' }],
    ['a wrong key of the same size', { 'x-api-key': `${key.slice(0, -1)}#` }],
    ['a shorter key', { 'x-api-key': key.slice(0, -1) }],
    ['a longer key', { 'x-api-key': `${key}x` }],
  ])('F04-C01 the three routes answer 401 to %s', async (_case, headers) => {
    for (const route of routes('nope')) {
      expect(await answer({ ...route, headers })).toEqual(unauthorized);
    }
  });

  test('F04-C01 a session cookie does not grant access', async () => {
    for (const route of routes(soldOut)) {
      expect(await answer({ ...route, cookies: { catraca_session: cookie } })).toEqual(unauthorized);
    }
  });

  test('F04-C01 the configured key passes authentication on the three routes', async () => {
    const [list, , ticket] = routes('nope');
    const headers = { 'x-api-key': key };
    expect((await answer({ ...list!, headers }))[0]).toBe(200);
    expect(await answer({ ...ticket!, headers })).toEqual([404, { error: 'ticket_not_found' }]);
    expect(await post('nope', goodBody)).toEqual(unknownEvent);
  });

  test.each(invalidBodies)(
    'F04-C01 the key is checked before the body: %s',
    async (_case, payload, headers) => {
      expect(await post('nope', payload, headers, null)).toEqual(unauthorized);
      expect(await post(soldOut, payload, headers, 'wrong')).toEqual(unauthorized);
    },
  );

  test.each(invalidBodies)(
    'F04-C06 an invalid body wins over the event and the seat: %s',
    async (_case, payload, headers) => {
      for (const id of [soldOut, 'evt_inexistente']) {
        expect(await post(id, payload, headers)).toEqual(invalid);
      }
      expect(await ticketRows(pool, soldOut)).toHaveLength(1);
    },
  );

  test('F04-C06 a JSON content type with a charset is accepted', async () => {
    const headers = { 'content-type': 'application/json; charset=utf-8' };
    expect(await post('nope', goodBody, headers)).toEqual(unknownEvent);
  });

  test.each([
    'ana@a.b.exemplo.com',
    'ana.silva+x@mail.eventos.exemplo.com.br',
    'ANA@Exemplo.COM',
  ])('F04-C06 a valid address passes the body check: %s', async (buyerEmail) => {
    const payload = JSON.stringify({ buyerEmail, cardNumber: card('0001') });
    expect(await post('nope', payload)).toEqual(unknownEvent);
  });

  test('F04-C01 IDs of up to 500 characters get the same answers', async () => {
    const id = 'x'.repeat(500);
    for (const route of routes(id)) expect(await answer(route)).toEqual(unauthorized);
    expect(await post(id, '{')).toEqual(invalid);
    expect(await post(id, goodBody)).toEqual(unknownEvent);
  });

  test('F04-C01 an unexpected failure is answered as internal_error', async () => {
    const brokenPool = createPool(testDatabaseUrl());
    await brokenPool.end();
    const broken = buildApp({ pool: brokenPool });
    const response = await broken.inject({
      url: '/api/partner/events',
      headers: { 'x-api-key': key },
      cookies: { catraca_session: cookie },
    });
    expect([response.statusCode, response.json()]).toEqual([500, { error: 'internal_error' }]);
    await broken.close();
  });

  test('F04-C01 neither the key nor a card number reaches the log', () => {
    expect(log).toContain('/api/partner/events');
    expect(log).not.toContain(key);
    expect(log).not.toContain(card('0001'));
  });
});
