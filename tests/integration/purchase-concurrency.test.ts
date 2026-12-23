import pg from 'pg';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { purchaseTicket, type PurchaseResult } from '../../src/services/purchase.js';
import { seededAccounts } from './events-helpers.js';
import { testDatabaseUrl } from './helpers.js';
import {
  card,
  insertPendingRow,
  occupied,
  publishedEventOf,
  userId,
  waitForLockWaiters,
} from './tickets-helpers.js';

const CONNECTIONS = 30;
const PURCHASES = 30;
const CAPACITY = 5;
const ROUNDS = 10;

describe('concurrent purchases', () => {
  const pool = new pg.Pool({ connectionString: testDatabaseUrl(), max: CONNECTIONS });
  let organizer: string;
  let participant: string;
  const purchase = (eventId: string) =>
    purchaseTicket(pool, {
      eventId,
      buyer: { channel: 'web', participantId: participant },
      cardNumber: card('0001'),
    });
  const tally = (results: PurchaseResult[]) => ({
    sold: results.filter((result) => result.ok).length,
    soldOut: results.filter((result) => !result.ok && result.reason === 'sold_out').length,
  });

  beforeAll(async () => {
    await seededAccounts(pool);
    organizer = await userId(pool, 'organizer.a');
    participant = await userId(pool, 'participant');
  });
  afterAll(async () => {
    await pool.end();
  });

  test(`F03-C10 ${PURCHASES} simultaneous purchases of ${CAPACITY} seats, ${ROUNDS} rounds`, async () => {
    const clients = await Promise.all(Array.from({ length: CONNECTIONS }, () => pool.connect()));
    const backends = await Promise.all(
      clients.map(async (client) => (await client.query('SELECT pg_backend_pid() AS pid')).rows[0].pid),
    );
    clients.forEach((client) => client.release());
    expect(new Set(backends).size).toBeGreaterThanOrEqual(20);

    for (let round = 1; round <= ROUNDS; round += 1) {
      const eventId = await publishedEventOf(pool, organizer, { capacity: String(CAPACITY) });
      // All started in the same tick: nothing serializes them but the database.
      const results = await Promise.all(Array.from({ length: PURCHASES }, () => purchase(eventId)));
      const seats = await occupied(pool, eventId);
      console.log(
        `round ${round}: ${JSON.stringify({ ...tally(results), occupied: seats, connections: pool.totalCount })}`,
      );
      expect(tally(results)).toEqual({ sold: CAPACITY, soldOut: PURCHASES - CAPACITY });
      expect(seats).toBe(CAPACITY);
    }
    expect(pool.totalCount).toBeGreaterThanOrEqual(20);
  });

  test('F03-C10 the seats are counted after the event lock, not before waiting', async () => {
    const eventId = await publishedEventOf(pool, organizer, { capacity: '1' });
    const holder = await pool.connect();
    try {
      await holder.query('BEGIN');
      await holder.query('SELECT 1 FROM events WHERE id = $1 FOR UPDATE', [eventId]);
      const waiting = purchase(eventId);
      await waitForLockWaiters(pool, 1);
      // Committed while the purchase waits: it must be part of its count.
      await insertPendingRow(holder, eventId, participant, 'HELDSEAT');
      await holder.query('COMMIT');
      expect(await waiting).toEqual({ ok: false, reason: 'sold_out' });
      expect(await occupied(pool, eventId)).toBe(1);
    } finally {
      holder.release();
    }
  });
});
