import { Writable } from 'node:stream';
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest';
import { buildApp } from '../../src/app.js';
import { loadConfig } from '../../src/config.js';
import { createPool } from '../../src/db/pool.js';
import { createDraft, eventFields, seededAccounts, sessions } from './events-helpers.js';
import { testDatabaseUrl } from './helpers.js';
import { postForm } from './identity-helpers.js';
import { card, publishedEventOf, runWorkerUntil, ticketRows, userId } from './tickets-helpers.js';

describe('partner API purchase', () => {
  const pool = createPool(testDatabaseUrl());
  let log = '';
  const stream = new Writable({
    write(chunk, _encoding, done) {
      log += String(chunk);
      done();
    },
  });
  const app = buildApp({ pool, logger: { level: 'trace', stream } });
  const key = loadConfig(process.env).partnerApiKey;
  const headers = { 'x-api-key': key };
  let who: Awaited<ReturnType<typeof sessions>>;
  let organizer: string;

  async function buy(eventId: string, ending = '0001', buyerEmail = 'ana@example.com') {
    const response = await app.inject({
      method: 'POST',
      url: `/api/partner/events/${eventId}/purchases`,
      headers,
      payload: { buyerEmail, cardNumber: card(ending) },
    });
    return { status: response.statusCode, body: response.json(), text: response.body };
  }
  const read = async (path: string) =>
    (await app.inject({ url: `/api/partner${path}`, headers })).json();
  const seats = async (eventId: string) =>
    (await read('/events')).find((event: { id: string }) => event.id === eventId).availableSeats;
  const newEvent = (capacity = '2') => publishedEventOf(pool, organizer, { capacity });

  beforeAll(async () => {
    // Fast gateway answers: the real delays are asserted by the F03 gateway tests.
    vi.stubEnv('GATEWAY_TEST_DELAY_SCALE', '0.05');
    await seededAccounts(pool);
    who = await sessions(app);
    organizer = await userId(pool, 'organizer.a');
  });
  afterAll(async () => {
    vi.unstubAllEnvs();
    await app.close();
    await pool.end();
  });

  test('F04-C03 a purchase is accepted as pending and reserves the seat', async () => {
    const id = await newEvent();
    const { status, body, text } = await buy(id);

    expect(status).toBe(202);
    expect(body.ticketId).toMatch(/^tkt_[a-z0-9]{12}$/);
    expect(body.code).toMatch(/^[A-HJ-NP-Z2-9]{8}$/);
    expect(text).toBe(`{"ticketId":"${body.ticketId}","code":"${body.code}","status":"pending"}`);
    const rows = await ticketRows(pool, id);
    expect(rows).toEqual([
      expect.objectContaining({
        id: body.ticketId,
        code: body.code,
        channel: 'partner',
        buyer_email: 'ana@example.com',
        participant_id: null,
        price_cents: 10000,
        status: 'pending',
        // Answered before the gateway did.
        processed: false,
      }),
    ]);
    expect(await seats(id)).toBe(1);
    expect(JSON.stringify(rows)).not.toContain(card('0001'));
  });

  test('F04-C04 the gateway answer reaches the tickets sold by the API', async () => {
    const id = await newEvent();
    const approved = (await buy(id, '0001')).body.ticketId;
    const declined = (await buy(id, '0002')).body.ticketId;
    await runWorkerUntil(pool, async () =>
      (await ticketRows(pool, id)).every((ticket) => ticket.processed),
    );

    expect((await read(`/tickets/${approved}`)).status).toBe('confirmed');
    expect((await read(`/tickets/${declined}`)).status).toBe('declined');
    expect(await seats(id)).toBe(1);
  });

  test('F04-C07 an unknown, draft or cancelled event is event_not_available', async () => {
    const draft = await createDraft(app, who.a);
    // Cancelled and full: the event is judged before the seat.
    const cancelled = await newEvent('1');
    await buy(cancelled);
    await pool.query(`UPDATE events SET status = 'cancelled' WHERE id = $1`, [cancelled]);

    for (const id of ['evt_inexistente', draft, cancelled, '', 'a/b', '%00', 'x'.repeat(600)]) {
      const { status, body } = await buy(id);
      expect([status, body]).toEqual([404, { error: 'event_not_available' }]);
    }
    expect(await ticketRows(pool, draft)).toEqual([]);
    expect(await ticketRows(pool, cancelled)).toHaveLength(1);
  });

  test('F04-C08 without a seat the answer is sold_out, until a refusal frees one', async () => {
    const id = await newEvent('1');
    expect((await buy(id, '0002')).status).toBe(202);
    const refused = await buy(id);
    expect([refused.status, refused.body]).toEqual([409, { error: 'sold_out' }]);

    await runWorkerUntil(pool, async () => (await ticketRows(pool, id))[0]!.processed);
    expect((await buy(id)).status).toBe(202);
    expect(await ticketRows(pool, id)).toHaveLength(2);
  });

  test('F04-C10 a purchase with the e-mail of an account is not linked to it', async () => {
    const id = await newEvent();
    const { body } = await buy(id, '0001', 'participant@catraca.test');

    expect((await ticketRows(pool, id))[0]!.participant_id).toBeNull();
    const mine = await app.inject({
      url: '/my-tickets',
      cookies: { catraca_session: who.participant },
    });
    expect(mine.statusCode).toBe(200);
    expect(mine.body).not.toContain(body.code);
    expect(mine.body).not.toContain(id);
  });

  test('F04-C11 API sales count against the capacity and keep their price', async () => {
    const id = await newEvent('3');
    await buy(id);
    await buy(id);
    const edit = (capacity: string, price: string) =>
      postForm(app, `/organizer/events/${id}`, { ...eventFields, capacity, price }, who.a);

    expect((await edit('1', '100,00')).statusCode).toBe(409);
    expect((await edit('3', '150,00')).statusCode).toBe(303);
    expect(await seats(id)).toBe(1);
    expect((await ticketRows(pool, id)).map((ticket) => ticket.price_cents)).toEqual([
      10000, 10000,
    ]);
  });

  test('F04-C09 30 concurrent requests for 5 seats sell exactly 5', async () => {
    const id = await newEvent('5');
    const answers = await Promise.all(
      Array.from({ length: 30 }, (_, i) => buy(id, '0001', `load${i}@example.com`)),
    );
    expect(answers.filter((answer) => answer.status === 202)).toHaveLength(5);
    expect(answers.filter((answer) => answer.status === 409)).toHaveLength(25);
    expect(await ticketRows(pool, id)).toHaveLength(5);
  });

  test('F04-C03 a failure while selling is internal_error and leaks nothing to the log', async () => {
    const brokenPool = createPool(testDatabaseUrl());
    await brokenPool.end();
    const broken = buildApp({ pool: brokenPool, logger: { level: 'trace', stream } });
    const response = await broken.inject({
      method: 'POST',
      url: '/api/partner/events/evt_x/purchases',
      headers,
      payload: { buyerEmail: 'ana@example.com', cardNumber: card('0001') },
    });
    expect([response.statusCode, response.json()]).toEqual([500, { error: 'internal_error' }]);
    await broken.close();

    expect(log).toContain('partner request failed');
    expect(log).not.toContain(key);
    for (const ending of ['0001', '0002']) expect(log).not.toContain(card(ending));
  });
});
