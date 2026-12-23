import pg from 'pg';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import type { TicketStatus } from '../../src/db/tickets.js';
import { newTicketCode } from '../../src/domain/tickets/code.js';
import { checkIn } from '../../src/features/checkin/service.js';
import { purchaseTicket } from '../../src/services/purchase.js';
import { seededAccounts } from './events-helpers.js';
import { testDatabaseUrl } from './helpers.js';
import {
  card,
  insertPendingRow,
  publishedEventOf,
  runWorkerUntil,
  userId,
  waitForLockWaiters,
} from './tickets-helpers.js';

const CONNECTIONS = 30;
const ATTEMPTS = 30;
const ROUNDS = 10;

describe('check-in', () => {
  const pool = new pg.Pool({ connectionString: testDatabaseUrl(), max: CONNECTIONS });
  let organizerA: string;
  let organizerB: string;
  let participant: string;

  beforeAll(async () => {
    await seededAccounts(pool);
    organizerA = await userId(pool, 'organizer.a');
    organizerB = await userId(pool, 'organizer.b');
    participant = await userId(pool, 'participant');
  });
  afterAll(async () => {
    await pool.end();
  });

  const newEvent = (ownerId = organizerA) => publishedEventOf(pool, ownerId, { capacity: '10' });

  async function newTicket(eventId: string, status: TicketStatus = 'confirmed'): Promise<string> {
    const code = newTicketCode();
    await insertPendingRow(pool, eventId, participant, code);
    await pool.query('UPDATE tickets SET status = $2 WHERE code = $1', [code, status]);
    return code;
  }

  async function stored(code: string) {
    const { rows } = await pool.query<{ status: string; checkedInAt: Date | null }>(
      'SELECT status, checked_in_at AS "checkedInAt" FROM tickets WHERE code = $1',
      [code],
    );
    return rows[0]!;
  }

  /** The message, or `not_found`. */
  async function attempt(eventId: string, code: unknown, ownerId = organizerA): Promise<string> {
    const result = await checkIn(pool, { eventId, ownerId, code });
    return result.outcome === 'checked' ? result.message : result.outcome;
  }

  test('F05-C01 a confirmed ticket is admitted and keeps its status', async () => {
    const eventId = await newEvent();
    const code = await newTicket(eventId);

    const result = await checkIn(pool, { eventId, ownerId: organizerA, code });

    expect(result).toMatchObject({
      outcome: 'checked',
      message: 'Entrada liberada',
      event: { id: eventId, ownerId: organizerA, status: 'published' },
    });
    const ticket = await stored(code);
    expect(ticket.status).toBe('confirmed');
    expect(ticket.checkedInAt).toBeInstanceOf(Date);
  });

  test('F05-C01 the code is trimmed and uppercased', async () => {
    const eventId = await newEvent();
    const code = await newTicket(eventId);

    expect(await attempt(eventId, ` \t${code.toLowerCase()} \r\n`)).toBe('Entrada liberada');
    expect((await stored(code)).checkedInAt).not.toBeNull();
  });

  test('F05-C02 a repeated code is refused and the first entry time stays', async () => {
    const eventId = await newEvent();
    const code = await newTicket(eventId);
    expect(await attempt(eventId, code)).toBe('Entrada liberada');
    const first = await stored(code);

    expect(await attempt(eventId, code)).toBe('Ingresso já utilizado');
    expect(await attempt(eventId, code)).toBe('Ingresso já utilizado');
    expect(await stored(code)).toEqual(first);
  });

  test.each(['pending', 'declined', 'cancelled', 'refunded'] as const)(
    'F05-C03 a %s ticket is not confirmed and receives no entry',
    async (status) => {
      const eventId = await newEvent();
      const code = await newTicket(eventId, status);

      expect(await attempt(eventId, code)).toBe('Ingresso não confirmado');
      expect(await stored(code)).toEqual({ status, checkedInAt: null });
    },
  );

  test('F05-C04 a ticket of another event is as invalid as a missing one', async () => {
    const eventId = await newEvent();
    const other = await newEvent();
    const unused = await newTicket(other);
    const pending = await newTicket(other, 'pending');
    const used = await newTicket(other);
    expect(await attempt(other, used)).toBe('Entrada liberada');

    for (const code of ['ZZZZZZZZ', '', 'A\0B', undefined, [unused], unused, pending, used]) {
      expect(await attempt(eventId, code), JSON.stringify(code)).toBe(
        'Ingresso inválido para este evento',
      );
    }
    expect((await stored(unused)).checkedInAt).toBeNull();
    expect((await stored(pending)).checkedInAt).toBeNull();
  });

  test('F05 a cancelled event admits nobody', async () => {
    const eventId = await newEvent();
    const code = await newTicket(eventId);
    await pool.query(`UPDATE events SET status = 'cancelled' WHERE id = $1`, [eventId]);

    expect(await attempt(eventId, code)).toBe('Evento cancelado');
    expect(await stored(code)).toEqual({ status: 'confirmed', checkedInAt: null });
  });

  test('X06 only the owner checks in, and only tickets of that event', async () => {
    const eventA = await newEvent(organizerA);
    const eventB = await newEvent(organizerB);
    const code = await newTicket(eventB);

    expect(await attempt(eventA, code, organizerA)).toBe('Ingresso inválido para este evento');
    expect(await attempt(eventB, code, organizerA)).toBe('not_found');
    expect(await attempt(eventB, code, participant)).toBe('not_found');
    expect(await attempt('evt_missing00000', code, organizerB)).toBe('not_found');
    expect(await attempt('evt_\0', code, organizerB)).toBe('not_found');
    expect((await stored(code)).checkedInAt).toBeNull();

    expect(await attempt(eventB, code, organizerB)).toBe('Entrada liberada');
  });

  test('X07 a purchased ticket enters only once, and only after confirmation', async () => {
    const eventId = await newEvent();
    const purchase = await purchaseTicket(pool, {
      eventId,
      buyer: { channel: 'web', participantId: participant },
      cardNumber: card('0003'),
    });
    if (!purchase.ok) throw new Error(purchase.reason);
    const { code } = purchase.ticket;

    expect(await attempt(eventId, code)).toBe('Ingresso não confirmado');
    expect(await stored(code)).toEqual({ status: 'pending', checkedInAt: null });

    // The slow card keeps the ticket pending above; its answer is then brought forward.
    await pool.query('UPDATE payment_jobs SET due_at = clock_timestamp() WHERE ticket_id = $1', [
      purchase.ticket.id,
    ]);
    await runWorkerUntil(pool,async () => (await stored(code)).status === 'confirmed');

    expect(await attempt(eventId, code)).toBe('Entrada liberada');
    expect(await attempt(eventId, code)).toBe('Ingresso já utilizado');
    const ticket = await stored(code);
    expect(ticket.status).toBe('confirmed');
    expect(ticket.checkedInAt).not.toBeNull();
  });

  test(`F05-C05 ${ATTEMPTS} simultaneous attempts admit exactly once, ${ROUNDS} rounds`, async () => {
    const clients = await Promise.all(Array.from({ length: CONNECTIONS }, () => pool.connect()));
    const backends = await Promise.all(
      clients.map(async (client) => (await client.query('SELECT pg_backend_pid() AS pid')).rows[0].pid),
    );
    clients.forEach((client) => client.release());
    expect(new Set(backends).size).toBeGreaterThanOrEqual(20);

    for (let round = 1; round <= ROUNDS; round += 1) {
      const eventId = await newEvent();
      const code = await newTicket(eventId);
      // All started in the same tick: nothing serializes them but the database.
      const messages = await Promise.all(
        Array.from({ length: ATTEMPTS }, () => attempt(eventId, code)),
      );
      const admitted = messages.filter((message) => message === 'Entrada liberada').length;
      const used = messages.filter((message) => message === 'Ingresso já utilizado').length;
      console.log(
        `round ${round}: ${JSON.stringify({ admitted, used, connections: pool.totalCount })}`,
      );
      expect({ admitted, used }).toEqual({ admitted: 1, used: ATTEMPTS - 1 });
      expect((await stored(code)).checkedInAt).not.toBeNull();
    }
    expect(pool.totalCount).toBeGreaterThanOrEqual(20);
  });

  test('F05-C05 the ticket is read after the event lock, not before waiting', async () => {
    const eventId = await newEvent();
    const code = await newTicket(eventId);
    const holder = await pool.connect();
    try {
      await holder.query('BEGIN');
      await holder.query('SELECT 1 FROM events WHERE id = $1 FOR UPDATE', [eventId]);
      const waiting = attempt(eventId, code);
      await waitForLockWaiters(pool, 1);
      // Committed while the attempt waits: it must be part of its decision.
      await holder.query('UPDATE tickets SET checked_in_at = now() WHERE code = $1', [code]);
      await holder.query('COMMIT');
      expect(await waiting).toBe('Ingresso já utilizado');
    } finally {
      holder.release();
    }
  });
});
