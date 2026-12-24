import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest';
import { buildApp } from '../../src/app.js';
import { loadConfig } from '../../src/config.js';
import { createPool } from '../../src/db/pool.js';
import { findTicketById } from '../../src/db/tickets.js';
import { cancelEvent } from '../../src/features/cancellation/service.js';
import { checkIn } from '../../src/features/checkin/service.js';
import { getDashboard } from '../../src/features/dashboard/query.js';
import { publishedEvent } from '../../src/services/events.js';
import { applyPaymentResult, processDueJobs } from '../../src/services/payments.js';
import { purchaseTicket } from '../../src/services/purchase.js';
import { createDraft, eventRow, seededAccounts, sessions } from './events-helpers.js';
import { testDatabaseUrl } from './helpers.js';
import { postForm } from './identity-helpers.js';
import {
  card,
  publishedEventOf,
  ticketRows,
  userId,
  waitForLockWaiters,
} from './tickets-helpers.js';

const ZEROS = { confirmed: 0, pending: 0, checkins: 0, available: 0, revenueCents: 0 };

describe('cancellation', () => {
  const pool = createPool(testDatabaseUrl());
  const app = buildApp({ pool });
  const headers = { 'x-api-key': loadConfig(process.env).partnerApiKey };
  let who: Awaited<ReturnType<typeof sessions>>;
  let organizerA: string;
  let organizerB: string;
  let participant: string;

  beforeAll(async () => {
    // Slow enough that no payment falls due on its own during a test.
    vi.stubEnv('GATEWAY_TEST_DELAY_SCALE', '1');
    await seededAccounts(pool);
    who = await sessions(app);
    organizerA = await userId(pool, 'organizer.a');
    organizerB = await userId(pool, 'organizer.b');
    participant = await userId(pool, 'participant');
  });
  afterAll(async () => {
    vi.unstubAllEnvs();
    await app.close();
    await pool.end();
  });

  const newEvent = (ownerId = organizerA, capacity = '10') =>
    publishedEventOf(pool, ownerId, { name: `Cancela ${Math.random()}`, capacity, price: '50,00' });

  const buyOnWeb = (eventId: string) =>
    purchaseTicket(pool, {
      eventId,
      buyer: { channel: 'web', participantId: participant },
      cardNumber: card('0001'),
    });
  const buyOnApi = (eventId: string) =>
    app.inject({
      method: 'POST',
      url: `/api/partner/events/${eventId}/purchases`,
      headers,
      payload: { buyerEmail: 'ana@example.com', cardNumber: card('0001') },
    });

  async function sell(eventId: string, channel: 'web' | 'partner' = 'web') {
    const sale = await purchaseTicket(pool, {
      eventId,
      buyer:
        channel === 'web'
          ? { channel, participantId: participant }
          : { channel, email: 'ana@example.com' },
      cardNumber: card('0001'),
    });
    if (!sale.ok) throw new Error(sale.reason);
    return sale.ticket;
  }
  async function confirmed(eventId: string, channel: 'web' | 'partner' = 'web') {
    const ticket = await sell(eventId, channel);
    expect(await applyPaymentResult(pool, ticket.id)).toBe('applied');
    return ticket;
  }
  const declined = async (eventId: string, channel: 'web' | 'partner') => {
    const ticket = await sell(eventId, channel);
    await pool.query(`UPDATE payment_jobs SET outcome = 'declined' WHERE ticket_id = $1`, [
      ticket.id,
    ]);
    await applyPaymentResult(pool, ticket.id);
    return ticket;
  };

  const statusOf = async (ticketId: string) => (await findTicketById(pool, ticketId))!.status;
  const occupying = async (eventId: string) =>
    (await ticketRows(pool, eventId)).filter((t) => ['pending', 'confirmed'].includes(t.status));

  /**
   * Starts both operations while the event row is held, the first one ahead in the queue,
   * so that they really compete and each order is exercised.
   */
  async function race<A, B>(eventId: string, first: () => Promise<A>, second: () => Promise<B>) {
    const holder = await pool.connect();
    await holder.query('BEGIN');
    await holder.query('SELECT 1 FROM events WHERE id = $1 FOR UPDATE', [eventId]);
    let a: Promise<A>;
    let b: Promise<B>;
    try {
      a = first();
      await waitForLockWaiters(pool, 1);
      b = second();
      await waitForLockWaiters(pool, 2);
    } finally {
      await holder.query('COMMIT');
      holder.release();
    }
    return Promise.all([a, b]);
  }

  test('X13 F07-C04 confirmed become refunded and pending cancelled on both channels', async () => {
    const eventId = await newEvent();
    const tickets = {
      used: await confirmed(eventId, 'web'),
      paid: await confirmed(eventId, 'partner'),
      waitingWeb: await sell(eventId, 'web'),
      waitingApi: await sell(eventId, 'partner'),
      refusedWeb: await declined(eventId, 'web'),
      refusedApi: await declined(eventId, 'partner'),
    };
    await checkIn(pool, { eventId, ownerId: organizerA, code: tickets.used.code });

    expect(await cancelEvent(pool, eventId, organizerA)).toBe('cancelled');

    const statuses = [];
    for (const ticket of Object.values(tickets)) statuses.push(await statusOf(ticket.id));
    expect(statuses).toEqual([
      'refunded',
      'refunded',
      'cancelled',
      'cancelled',
      'declined',
      'declined',
    ]);
    const rows = await ticketRows(pool, eventId);
    expect(rows.every((row) => row.processed)).toBe(true);
    // The admission stays recorded, and the dashboard counts it no more.
    expect((await findTicketById(pool, tickets.used.id))!.checkedIn).toBe(true);
    expect(await getDashboard(pool, eventId, organizerA)).toEqual({ ...ZEROS, refunded: 2 });
  });

  test('X13 F07-C05 an answer for a cancelled ticket changes nothing', async () => {
    const eventId = await newEvent();
    const ticket = await sell(eventId);
    await cancelEvent(pool, eventId, organizerA);

    expect(await applyPaymentResult(pool, ticket.id)).toBe('ignored');
    expect(await processDueJobs(pool)).toEqual([]);
    expect(await statusOf(ticket.id)).toBe('cancelled');
  });

  test('X13 F07-C09 a purchase disputing with the cancellation leaves no live ticket', async () => {
    for (let round = 0; round < 5; round += 1) {
      const sellsFirst = await newEvent();
      const [sale] = await race(
        sellsFirst,
        () => buyOnWeb(sellsFirst),
        () => cancelEvent(pool, sellsFirst, organizerA),
      );
      expect(sale.ok).toBe(true);
      expect((await ticketRows(pool, sellsFirst)).map((t) => t.status)).toEqual(['cancelled']);

      const cancelsFirst = await newEvent();
      const [, late] = await race(
        cancelsFirst,
        () => cancelEvent(pool, cancelsFirst, organizerA),
        () => buyOnWeb(cancelsFirst),
      );
      expect(late).toEqual({ ok: false, reason: 'event_not_available' });
      expect(await ticketRows(pool, cancelsFirst)).toEqual([]);
    }
  });

  test('X13 F07-C09 many purchases around the cancellation, on both channels', async () => {
    for (let round = 0; round < 5; round += 1) {
      const eventId = await newEvent(organizerA, '20');
      const sales = Array.from({ length: 10 }, () => [buyOnWeb(eventId), buyOnApi(eventId)]);
      const [result] = await Promise.all([
        cancelEvent(pool, eventId, organizerA),
        ...sales.flat(),
      ]);
      expect(result).toBe('cancelled');
      expect(await occupying(eventId)).toEqual([]);
    }
  });

  test('X13 F07-C04 a payment answer disputing with the cancellation', async () => {
    for (const paysFirst of [true, false]) {
      const eventId = await newEvent();
      const { id } = await sell(eventId);
      const pay = () => applyPaymentResult(pool, id);
      const cancel = () => cancelEvent(pool, eventId, organizerA);
      if (paysFirst) await race(eventId, pay, cancel);
      else await race(eventId, cancel, pay);
      expect(await statusOf(id)).toBe(paysFirst ? 'refunded' : 'cancelled');
    }
  });

  test('X13 F07-C06 a check-in disputing with the cancellation', async () => {
    for (const entersFirst of [true, false]) {
      const eventId = await newEvent();
      const { id, code } = await confirmed(eventId);
      const enter = () => checkIn(pool, { eventId, ownerId: organizerA, code });
      const cancel = () => cancelEvent(pool, eventId, organizerA);
      const message = entersFirst
        ? (await race(eventId, enter, cancel))[0]
        : (await race(eventId, cancel, enter))[1];
      expect(message).toMatchObject({
        message: entersFirst ? 'Entrada liberada' : 'Evento cancelado',
      });
      expect((await findTicketById(pool, id))!.checkedIn).toBe(entersFirst);
      expect(await statusOf(id)).toBe('refunded');
    }
  });

  test('X13 F07-C01 cancelling one event leaves every other one as it was', async () => {
    const target = await newEvent(organizerA);
    const sibling = await newEvent(organizerA);
    const foreign = await newEvent(organizerB);
    for (const eventId of [target, sibling, foreign]) {
      await confirmed(eventId, 'web');
      await confirmed(eventId, 'partner');
      await sell(eventId);
    }
    const snapshot = async (eventId: string, ownerId: string) => ({
      event: await eventRow(pool, eventId),
      tickets: await ticketRows(pool, eventId),
      jobs: (
        await pool.query(
          `SELECT j.* FROM payment_jobs j JOIN tickets t ON t.id = j.ticket_id
            WHERE t.event_id = $1 ORDER BY j.ticket_id`,
          [eventId],
        )
      ).rows,
      dashboard: await getDashboard(pool, eventId, ownerId),
    });
    const before = [await snapshot(sibling, organizerA), await snapshot(foreign, organizerB)];

    expect(await cancelEvent(pool, target, organizerA)).toBe('cancelled');

    expect([await snapshot(sibling, organizerA), await snapshot(foreign, organizerB)]).toEqual(
      before,
    );
    expect(await occupying(target)).toEqual([]);
  });

  test('X13 F07-C01 only the owner cancels, and only a published event', async () => {
    const eventId = await newEvent();
    const { id } = await sell(eventId);
    const draft = await createDraft(app, who.a);

    expect(await cancelEvent(pool, eventId, organizerB)).toBe('not_found');
    expect(await cancelEvent(pool, 'evt_000000000000', organizerA)).toBe('not_found');
    expect(await cancelEvent(pool, 'evt_\0', organizerA)).toBe('not_found');
    expect(await cancelEvent(pool, draft, organizerA)).toBe('not_published');
    expect((await eventRow(pool, eventId)).status).toBe('published');
    expect(await statusOf(id)).toBe('pending');

    await cancelEvent(pool, eventId, organizerA);
    expect(await cancelEvent(pool, eventId, organizerA)).toBe('not_published');
  });

  test('X13 F07-C01 an update of zero rows cancels nothing', async () => {
    const eventId = await newEvent();
    const paid = await confirmed(eventId);
    const waiting = await sell(eventId);
    await pool.query(`CREATE FUNCTION keep_event() RETURNS trigger LANGUAGE plpgsql
      AS 'BEGIN RETURN NULL; END'`);
    await pool.query(`CREATE TRIGGER keep_event BEFORE UPDATE ON events
      FOR EACH ROW EXECUTE FUNCTION keep_event()`);
    try {
      await expect(cancelEvent(pool, eventId, organizerA)).rejects.toThrow('changed 0 rows');
    } finally {
      await pool.query('DROP TRIGGER keep_event ON events');
      await pool.query('DROP FUNCTION keep_event()');
    }
    expect((await eventRow(pool, eventId)).status).toBe('published');
    expect([await statusOf(paid.id), await statusOf(waiting.id)]).toEqual(['confirmed', 'pending']);
    expect((await ticketRows(pool, eventId)).map((t) => t.processed)).toEqual([true, false]);
  });

  test('X12 F07-C02 F07-C03 a cancelled event leaves the storefront for good', async () => {
    const eventId = await newEvent();
    const home = async () => (await app.inject({ url: '/' })).body;
    expect(await home()).toContain(eventId);

    await postForm(app, `/organizer/events/${eventId}/cancel`, {}, who.a);

    expect(await home()).not.toContain(eventId);
    expect(await publishedEvent(pool, eventId)).toBeNull();
    expect((await app.inject({ url: `/events/${eventId}` })).statusCode).toBe(404);
    const web = await postForm(
      app,
      `/events/${eventId}/purchases`,
      { cardNumber: card('0001') },
      who.participant,
    );
    expect(web.statusCode).toBe(404);
    const url = `/organizer/events/${eventId}`;
    expect((await postForm(app, url, { name: 'x' }, who.a)).statusCode).toBe(409);
    expect((await postForm(app, `${url}/publish`, {}, who.a)).statusCode).toBe(409);
    expect((await eventRow(pool, eventId)).status).toBe('cancelled');
    expect(await ticketRows(pool, eventId)).toEqual([]);
  });

  test('X14 F07-C07 the API drops the event and reports its tickets', async () => {
    const eventId = await newEvent(organizerA, '2');
    const paid = await confirmed(eventId, 'partner');
    const waiting = await sell(eventId, 'partner');
    expect((await buyOnApi(eventId)).json()).toEqual({ error: 'sold_out' });
    const read = async (path: string) =>
      (await app.inject({ url: `/api/partner/${path}`, headers })).json();

    await cancelEvent(pool, eventId, organizerA);

    expect(JSON.stringify(await read('events'))).not.toContain(eventId);
    const sale = await buyOnApi(eventId);
    expect([sale.statusCode, sale.json()]).toEqual([404, { error: 'event_not_available' }]);
    expect(await read(`tickets/${paid.id}`)).toMatchObject({ status: 'refunded' });
    expect(await read(`tickets/${waiting.id}`)).toMatchObject({ status: 'cancelled' });
  });

  test('X15 F07-C06 nobody gets in after the cancellation', async () => {
    const eventId = await newEvent();
    const { id, code } = await confirmed(eventId, 'partner');
    await cancelEvent(pool, eventId, organizerA);

    const response = await postForm(
      app,
      `/organizer/events/${eventId}/check-in`,
      { code },
      who.a,
    );

    expect(response.body).toContain('<p data-testid="checkin-result">Evento cancelado</p>');
    const ticket = await app.inject({ url: `/api/partner/tickets/${id}`, headers });
    expect(ticket.json()).toMatchObject({ status: 'refunded', checkedIn: false });
  });

  test('X16 F07-C08 the dashboard of E3 has one refund and zeros', async () => {
    const eventId = await newEvent(organizerA, '5');
    await sell(eventId, 'partner');
    await confirmed(eventId, 'partner');
    expect(await getDashboard(pool, eventId, organizerA)).toMatchObject({
      confirmed: 1,
      pending: 1,
      revenueCents: 5000,
    });

    await cancelEvent(pool, eventId, organizerA);

    expect(await getDashboard(pool, eventId, organizerA)).toEqual({ ...ZEROS, refunded: 1 });
  });
});
