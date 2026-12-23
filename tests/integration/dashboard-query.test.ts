import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest';
import { buildApp } from '../../src/app.js';
import { loadConfig } from '../../src/config.js';
import { createPool } from '../../src/db/pool.js';
import { findTicketById, type TicketStatus } from '../../src/db/tickets.js';
import { newId } from '../../src/domain/ids.js';
import { newTicketCode } from '../../src/domain/tickets/code.js';
import { checkIn } from '../../src/features/checkin/service.js';
import { getDashboard, type Dashboard } from '../../src/features/dashboard/query.js';
import { updateEvent } from '../../src/services/events.js';
import { purchaseTicket, type Buyer } from '../../src/services/purchase.js';
import { eventFields, seededAccounts, sessions } from './events-helpers.js';
import { testDatabaseUrl } from './helpers.js';
import { postForm } from './identity-helpers.js';
import {
  card,
  publishedEventOf,
  runWorkerUntil,
  ticketRows,
  userId,
} from './tickets-helpers.js';

const EMPTY: Dashboard = {
  confirmed: 0,
  pending: 0,
  checkins: 0,
  available: 10,
  revenueCents: 0,
  refunded: 0,
};

describe('dashboard query', () => {
  const pool = createPool(testDatabaseUrl());
  const app = buildApp({ pool });
  let session: string;
  let organizerA: string;
  let organizerB: string;
  let participant: string;

  beforeAll(async () => {
    vi.stubEnv('GATEWAY_TEST_DELAY_SCALE', '0.05');
    await seededAccounts(pool);
    session = (await sessions(app)).participant;
    organizerA = await userId(pool, 'organizer.a');
    organizerB = await userId(pool, 'organizer.b');
    participant = await userId(pool, 'participant');
  });
  afterAll(async () => {
    vi.unstubAllEnvs();
    await app.close();
    await pool.end();
  });

  const newEvent = (fields: Partial<typeof eventFields> = {}) =>
    publishedEventOf(pool, organizerA, { capacity: '10', price: '10,00', ...fields });

  const dashboard = (eventId: string, ownerId = organizerA) =>
    getDashboard(pool, eventId, ownerId);

  /** A ticket in any status, written directly, on either channel. */
  async function insertTicket(
    eventId: string,
    status: TicketStatus,
    priceCents: number,
    channel: 'web' | 'partner' = 'web',
    admitted = false,
  ) {
    await pool.query(
      `INSERT INTO tickets
         (id, code, event_id, channel, participant_id, buyer_email, price_cents, status,
          checked_in_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, CASE WHEN $9 THEN clock_timestamp() END)`,
      [
        newId('tkt'),
        newTicketCode(),
        eventId,
        channel,
        channel === 'web' ? participant : null,
        channel === 'partner' ? 'ana@example.com' : null,
        priceCents,
        status,
        admitted,
      ],
    );
  }

  /** A real sale whose payment the worker resolves. */
  async function sell(eventId: string, ending = '0001', buyer?: Buyer) {
    const sale = await purchaseTicket(pool, {
      eventId,
      buyer: buyer ?? { channel: 'web', participantId: participant },
      cardNumber: card(ending),
    });
    if (!sale.ok) throw new Error(sale.reason);
    return sale.ticket;
  }
  const resolved = (eventId: string) =>
    runWorkerUntil(pool, async () => (await ticketRows(pool, eventId)).every((t) => t.processed));

  test('X08 an event without sales has zeros and every seat', async () => {
    expect(await dashboard(await newEvent())).toEqual(EMPTY);
  });

  test('X08 only the authorized event is counted, and the new capacity shows', async () => {
    const eventId = await newEvent({ capacity: '2' });
    const other = await newEvent();
    await insertTicket(other, 'confirmed', 1000);

    expect(await dashboard(eventId)).toEqual({ ...EMPTY, available: 2 });
    const update = await updateEvent(pool, eventId, organizerA, {
      ...eventFields,
      capacity: '9',
    });
    expect(update.outcome).toBe('updated');
    expect(await dashboard(eventId)).toEqual({ ...EMPTY, available: 9 });
  });

  test('X08 someone else, a missing event and a NUL ID get nothing', async () => {
    const eventId = await newEvent();
    await insertTicket(eventId, 'confirmed', 1000);

    expect(await dashboard(eventId, organizerB)).toBeNull();
    expect(await dashboard('evt_000000000000')).toBeNull();
    expect(await dashboard('evt_\0')).toBeNull();
  });

  test('X09 each status counts once, and revenue keeps only the paid prices', async () => {
    const eventId = await newEvent();
    await insertTicket(eventId, 'confirmed', 10_000);
    await insertTicket(eventId, 'confirmed', 15_050, 'partner', true);
    await insertTicket(eventId, 'pending', 20_000);
    await insertTicket(eventId, 'declined', 30_000, 'partner');
    await insertTicket(eventId, 'cancelled', 40_000);
    await insertTicket(eventId, 'refunded', 50_000, 'web', true);
    await insertTicket(eventId, 'refunded', 60_000, 'partner');

    expect(await dashboard(eventId)).toEqual({
      confirmed: 2,
      pending: 1,
      checkins: 1,
      available: 7,
      revenueCents: 25_050,
      refunded: 2,
    });
  });

  test('X09 a refusal frees the seat and a new price does not change past revenue', async () => {
    const eventId = await newEvent({ capacity: '4', price: '100,00' });
    await sell(eventId);
    await resolved(eventId);
    const refused = await sell(eventId, '0002');
    expect(await dashboard(eventId)).toMatchObject({
      confirmed: 1,
      pending: 1,
      available: 2,
      revenueCents: 10_000,
    });

    await resolved(eventId);
    expect((await findTicketById(pool, refused.id))!.status).toBe('declined');
    expect(await dashboard(eventId)).toMatchObject({
      confirmed: 1,
      pending: 0,
      available: 3,
      revenueCents: 10_000,
    });

    await updateEvent(pool, eventId, organizerA, {
      ...eventFields,
      capacity: '4',
      price: '150,00',
    });
    expect((await dashboard(eventId))!.revenueCents).toBe(10_000);
  });

  test('X09 a cancelled event has no seats', async () => {
    const eventId = await newEvent();
    await insertTicket(eventId, 'refunded', 1000);
    await pool.query(`UPDATE events SET status = 'cancelled' WHERE id = $1`, [eventId]);

    expect(await dashboard(eventId)).toEqual({ ...EMPTY, available: 0, refunded: 1 });
  });

  test('X09 revenue beyond the integer range stays exact', async () => {
    const eventId = await newEvent();
    await insertTicket(eventId, 'confirmed', 2_000_000_000);
    await insertTicket(eventId, 'confirmed', 2_000_000_001);

    expect((await dashboard(eventId))!.revenueCents).toBe(4_000_000_001);
  });

  test('X10 API and web sales add up once, even with the e-mail of an account', async () => {
    const eventId = await newEvent({ capacity: '3' });
    const web = await postForm(
      app,
      `/events/${eventId}/purchases`,
      { cardNumber: card('0001') },
      session,
    );
    expect(web.statusCode).toBe(303);
    const api = await app.inject({
      method: 'POST',
      url: `/api/partner/events/${eventId}/purchases`,
      headers: { 'x-api-key': loadConfig(process.env).partnerApiKey },
      payload: { buyerEmail: 'participant@catraca.test', cardNumber: card('0001') },
    });
    expect(api.statusCode).toBe(202);
    await resolved(eventId);

    expect(await dashboard(eventId)).toEqual({
      ...EMPTY,
      confirmed: 2,
      available: 1,
      revenueCents: 2000,
    });
    // The sale of the API stays without an account.
    const partner = await findTicketById(pool, api.json().ticketId);
    expect([partner!.channel, partner!.participantId]).toEqual(['partner', null]);
    const mine = await app.inject({
      url: '/my-tickets',
      cookies: { catraca_session: session },
    });
    expect(mine.body.split(`data-event-id="${eventId}"`)).toHaveLength(2);
  });

  test('X11 an admission adds a check-in without reducing confirmed or revenue', async () => {
    const eventId = await newEvent({ capacity: '3' });
    const { code } = await sell(eventId);
    await resolved(eventId);
    const before = { ...EMPTY, confirmed: 1, available: 2, revenueCents: 1000 };
    expect(await dashboard(eventId)).toEqual(before);

    const admission = { eventId, ownerId: organizerA, code };
    expect(await checkIn(pool, admission)).toMatchObject({ message: 'Entrada liberada' });
    expect(await dashboard(eventId)).toEqual({ ...before, checkins: 1 });

    expect(await checkIn(pool, admission)).toMatchObject({ message: 'Ingresso já utilizado' });
    expect(await dashboard(eventId)).toEqual({ ...before, checkins: 1 });
  });
});
