import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import { buildApp } from '../../src/app.js';
import { loadConfig } from '../../src/config.js';
import { createPool } from '../../src/db/pool.js';
import { purchaseTicket, type Buyer } from '../../src/services/purchase.js';
import { createDraft, eventFields, seededAccounts, sessions } from './events-helpers.js';
import { testDatabaseUrl } from './helpers.js';
import { postForm } from './identity-helpers.js';
import { card, publishedEventOf, userId } from './tickets-helpers.js';

describe('partner API reads', () => {
  const pool = createPool(testDatabaseUrl());
  const app = buildApp({ pool });
  const headers = { 'x-api-key': loadConfig(process.env).partnerApiKey };
  let session: string;
  let organizer: string;
  let participant: string;

  const get = (url: string) => app.inject({ url: `/api/partner${url}`, headers });
  const list = async () => (await get('/events')).json<Array<Record<string, unknown>>>();
  const listed = async (id: string) => (await list()).find((event) => event.id === id);

  async function sell(eventId: string, buyer: Buyer) {
    const sale = await purchaseTicket(pool, { eventId, buyer, cardNumber: card('0001') });
    if (!sale.ok) throw new Error(sale.reason);
    return sale.ticket;
  }
  const byPartner: Buyer = { channel: 'partner', email: 'ana@example.com' };
  const setStatus = (id: string, status: string) =>
    pool.query('UPDATE tickets SET status = $2 WHERE id = $1', [id, status]);

  beforeAll(async () => {
    await seededAccounts(pool);
    session = (await sessions(app)).a;
    organizer = await userId(pool, 'organizer.a');
    participant = await userId(pool, 'participant');
  });
  beforeEach(async () => {
    await pool.query('TRUNCATE events CASCADE');
  });
  afterAll(async () => {
    await app.close();
    await pool.end();
  });

  test('X04 F04-C02 an event created, published and edited on the web appears in the API', async () => {
    const id = await createDraft(app, session, { name: 'X04', capacity: '4', price: '12,34' });
    expect(await list()).toEqual([]);

    await postForm(app, `/organizer/events/${id}/publish`, {}, session);
    const response = await get('/events');
    expect(response.statusCode).toBe(200);
    expect(response.headers['content-type']).toContain('application/json');
    expect(response.body).toBe(
      `[{"id":"${id}","name":"X04","startsAt":"2030-12-01T20:00:00-03:00",` +
        '"priceCents":1234,"availableSeats":4}]',
    );

    const fields = { ...eventFields, name: 'X04', capacity: '6', price: '150,00' };
    await postForm(app, `/organizer/events/${id}`, fields, session);
    expect(await listed(id)).toMatchObject({ priceCents: 15000, availableSeats: 6 });
  });

  test('X04 only published events are listed, by start, in -03:00', async () => {
    const later = await publishedEventOf(pool, organizer, { startsAt: '2031-01-01T10:00' });
    const sooner = await publishedEventOf(pool, organizer, { startsAt: '2030-12-31T23:30' });
    await createDraft(app, session);
    const cancelled = await publishedEventOf(pool, organizer);
    await pool.query(`UPDATE events SET status = 'cancelled' WHERE id = $1`, [cancelled]);
    await pool.query(`UPDATE events SET starts_at = '2031-01-01T02:30:45Z' WHERE id = $1`, [sooner]);

    expect((await list()).map((event) => [event.id, event.startsAt])).toEqual([
      [sooner, '2030-12-31T23:30:45-03:00'],
      [later, '2031-01-01T10:00:00-03:00'],
    ]);
  });

  test('X04 pending and confirmed tickets of both channels take seats', async () => {
    const id = await publishedEventOf(pool, organizer, { capacity: '5' });
    const other = await publishedEventOf(pool, organizer, { capacity: '5' });
    await sell(id, byPartner);
    const web = await sell(id, { channel: 'web', participantId: participant });
    await setStatus(web.id, 'confirmed');
    for (const status of ['declined', 'cancelled', 'refunded']) {
      await setStatus((await sell(id, byPartner)).id, status);
    }

    expect((await listed(id))?.availableSeats).toBe(3);
    expect((await listed(other))?.availableSeats).toBe(5);

    // The application never lets the capacity drop below the sales; the API still clamps.
    await pool.query('UPDATE events SET capacity = 1 WHERE id = $1', [id]);
    expect((await listed(id))?.availableSeats).toBe(0);
  });

  test('X04 events and occupation come from one statement, with a stable order', async () => {
    const ids: string[] = [];
    for (let i = 0; i < 3; i += 1) ids.push(await publishedEventOf(pool, organizer));
    await sell(ids[1]!, byPartner);
    // Same start and creation: the ID decides.
    await pool.query(`UPDATE events SET created_at = '2026-01-01T00:00:00Z'`);

    const spy = vi.spyOn(pool, 'query');
    const events = await list();
    expect(spy).toHaveBeenCalledTimes(1);
    spy.mockRestore();
    expect(events.map((event) => [event.id, event.availableSeats])).toEqual(
      [...ids].sort().map((id) => [id, id === ids[1] ? 1 : 2]),
    );
  });

  test.each<[string, () => Buyer]>([
    ['partner', () => byPartner],
    ['web', () => ({ channel: 'web', participantId: participant })],
  ])('X04 F04-C05 a %s ticket is read with its status and check-in', async (_channel, buyer) => {
    const eventId = await publishedEventOf(pool, organizer);
    const { id, code } = await sell(eventId, buyer());
    const expected = (status: string, checkedIn: boolean) =>
      `{"ticketId":"${id}","code":"${code}","eventId":"${eventId}",` +
      `"status":"${status}","checkedIn":${checkedIn}}`;
    const read = async () => {
      const response = await get(`/tickets/${id}`);
      expect(response.statusCode).toBe(200);
      return response.body;
    };

    expect(await read()).toBe(expected('pending', false));
    for (const status of ['confirmed', 'declined', 'cancelled', 'refunded']) {
      await setStatus(id, status);
      expect(await read()).toBe(expected(status, false));
    }
    await pool.query('UPDATE tickets SET checked_in_at = clock_timestamp() WHERE id = $1', [id]);
    expect(await read()).toBe(expected('refunded', true));
    await setStatus(id, 'confirmed');
    expect(await read()).toBe(expected('confirmed', true));
  });

  test.each([
    ['unknown', 'tkt_inexistente'],
    ['empty', ''],
    ['with NUL', 'tkt_%00'],
    ['with a slash', 'a/b'],
    ['of 600 characters', 'x'.repeat(600)],
  ])('X04 F04-C05 an ID that is %s is ticket_not_found', async (_case, id) => {
    const response = await get(`/tickets/${id}`);
    expect([response.statusCode, response.body]).toEqual([404, '{"error":"ticket_not_found"}']);
  });

  test('X04 a database failure on a read is answered as internal_error', async () => {
    const brokenPool = createPool(testDatabaseUrl());
    await brokenPool.end();
    const broken = buildApp({ pool: brokenPool });
    for (const url of ['/api/partner/events', '/api/partner/tickets/tkt_x']) {
      const response = await broken.inject({ url, headers });
      expect([response.statusCode, response.json()]).toEqual([500, { error: 'internal_error' }]);
    }
    await broken.close();
  });
});
