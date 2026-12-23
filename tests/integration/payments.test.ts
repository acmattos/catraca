import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import { createPool } from '../../src/db/pool.js';
import { applyPaymentResult, processDueJobs } from '../../src/services/payments.js';
import { purchaseTicket } from '../../src/services/purchase.js';
import { seededAccounts } from './events-helpers.js';
import { testDatabaseUrl } from './helpers.js';
import {
  card,
  occupied,
  publishedEventOf,
  runWorkerUntil,
  ticketRows,
  userId,
} from './tickets-helpers.js';

/** Fast answers in 50 to 80 ms, slow ones in 610 to 780 ms. */
const SCALE = '0.02';

describe('asynchronous payments', () => {
  const pool = createPool(testDatabaseUrl());
  let organizer: string;
  let participant: string;

  const buy = async (eventId: string, ending: string, db = pool) => {
    const result = await purchaseTicket(db, {
      eventId,
      buyer: { channel: 'web', participantId: participant },
      cardNumber: card(ending),
    });
    if (!result.ok) throw new Error(result.reason);
    return result.ticket.id;
  };
  const statusOf = async (ticketId: string) =>
    (await pool.query('SELECT status FROM tickets WHERE id = $1', [ticketId])).rows[0].status;
  const newEvent = (capacity = '5') => publishedEventOf(pool, organizer, { capacity });
  const resolved = (eventId: string) => async () =>
    (await ticketRows(pool, eventId)).every((row) => row.processed);
  const passed = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

  beforeAll(async () => {
    await seededAccounts(pool);
    organizer = await userId(pool, 'organizer.a');
    participant = await userId(pool, 'participant');
  });
  beforeEach(async () => {
    await pool.query('TRUNCATE payment_jobs, tickets');
    vi.stubEnv('NODE_ENV', 'test');
    vi.stubEnv('GATEWAY_TEST_DELAY_SCALE', SCALE);
  });
  afterEach(() => vi.unstubAllEnvs());
  afterAll(async () => {
    await pool.end();
  });

  test('F03-C07 the job is scheduled within the interval of the card, after the purchase', async () => {
    vi.unstubAllEnvs();
    const id = await newEvent();
    await buy(id, '0001');
    await buy(id, '0003');
    const { rows } = await pool.query<{ ms: number }>(
      `SELECT (extract(epoch FROM j.due_at - t.created_at) * 1000)::float8 AS ms
         FROM tickets t JOIN payment_jobs j ON j.ticket_id = t.id
        WHERE t.event_id = $1 ORDER BY t.created_at`,
      [id],
    );
    const [fast, slow] = rows.map((row) => row.ms);
    expect(fast).toBeGreaterThanOrEqual(2_000);
    expect(fast).toBeLessThanOrEqual(5_000);
    expect(slow).toBeGreaterThanOrEqual(30_000);
    expect(slow).toBeLessThanOrEqual(40_000);
    // Neither is due yet, so a worker cycle does nothing.
    expect(await processDueJobs(pool)).toEqual([]);
  });

  test('F03-C05 approvals confirm and keep the seat', async () => {
    const id = await newEvent();
    await buy(id, '0001');
    await buy(id, '0003');
    await runWorkerUntil(pool, resolved(id));
    expect((await ticketRows(pool, id)).map((row) => row.status)).toEqual([
      'confirmed',
      'confirmed',
    ]);
    expect(await occupied(pool, id)).toBe(2);
  });

  test('F03-C06 refusals decline and free the seat', async () => {
    const id = await newEvent('3');
    for (const ending of ['0002', '0004', '0005']) await buy(id, ending);
    await expect(buy(id, '0001')).rejects.toThrow('sold_out');
    await runWorkerUntil(pool, resolved(id));
    expect((await ticketRows(pool, id)).map((row) => row.status)).toEqual([
      'declined',
      'declined',
      'declined',
    ]);
    expect(await occupied(pool, id)).toBe(0);
    await buy(id, '0001');
  });

  test('F03-C13 a fast payment started after a slow one finishes first', async () => {
    const id = await newEvent();
    const slow = await buy(id, '0003');
    const fast = await buy(id, '0001');
    await runWorkerUntil(pool, async () => (await statusOf(fast)) !== 'pending');
    expect(await statusOf(fast)).toBe('confirmed');
    expect(await statusOf(slow)).toBe('pending');
    await runWorkerUntil(pool, resolved(id));
    expect(await statusOf(slow)).toBe('confirmed');
  });

  test('F03-C14 a repeated or reprocessed answer changes nothing', async () => {
    const id = await newEvent();
    const ticket = await buy(id, '0001');
    await runWorkerUntil(pool, resolved(id));
    expect(await applyPaymentResult(pool, ticket)).toBe('ignored');

    await pool.query(
      `UPDATE payment_jobs SET outcome = 'declined', processed_at = NULL WHERE ticket_id = $1`,
      [ticket],
    );
    expect(await processDueJobs(pool)).toEqual([{ ticketId: ticket, result: 'ignored' }]);
    expect(await statusOf(ticket)).toBe('confirmed');
    expect((await ticketRows(pool, id))[0]!.processed).toBe(true);
    expect(await applyPaymentResult(pool, 'tkt_unknown')).toBe('ignored');
  });

  test('F03-C14 two workers on the same job apply it exactly once', async () => {
    const id = await newEvent();
    const ticket = await buy(id, '0001');
    const results = await Promise.all([1, 2, 3, 4].map(() => applyPaymentResult(pool, ticket)));
    expect(results.sort()).toEqual(['applied', 'ignored', 'ignored', 'ignored']);
    expect(await statusOf(ticket)).toBe('confirmed');
  });

  test('F03-C14 an answer for an event that is no longer published changes no ticket', async () => {
    const id = await newEvent();
    const ticket = await buy(id, '0001');
    await pool.query(`UPDATE events SET status = 'cancelled' WHERE id = $1`, [id]);
    expect(await applyPaymentResult(pool, ticket)).toBe('ignored');
    expect(await statusOf(ticket)).toBe('pending');
    expect((await ticketRows(pool, id))[0]!.processed).toBe(true);
  });

  test('F03-C15 a job that fell due while nothing was running is resolved afterwards', async () => {
    const id = await newEvent();
    const before = createPool(testDatabaseUrl());
    const ticket = await buy(id, '0001', before);
    await before.end();
    await passed(150);
    expect(await statusOf(ticket)).toBe('pending');

    const after = createPool(testDatabaseUrl());
    try {
      expect(await processDueJobs(after)).toEqual([{ ticketId: ticket, result: 'applied' }]);
    } finally {
      await after.end();
    }
    expect(await statusOf(ticket)).toBe('confirmed');
  });
});
