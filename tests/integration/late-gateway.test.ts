import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { createPool } from '../../src/db/pool.js';
import { cancelEvent } from '../../src/features/cancellation/service.js';
import { getDashboard } from '../../src/features/dashboard/query.js';
import { applyPaymentResult, processDueJobs } from '../../src/services/payments.js';
import { purchaseTicket } from '../../src/services/purchase.js';
import { seededAccounts } from './events-helpers.js';
import { testDatabaseUrl } from './helpers.js';
import { card, publishedEventOf, ticketRows, userId } from './tickets-helpers.js';

// docs/features/F07-cancellation/spec.md, section 9. Cancelling closes the jobs, so a late
// answer has to be forced: no worker runs against this database but the calls below.
describe('gateway answers after a cancellation', () => {
  const pool = createPool(testDatabaseUrl());
  let organizer: string;
  let participant: string;

  beforeAll(async () => {
    await seededAccounts(pool);
    organizer = await userId(pool, 'organizer.a');
    participant = await userId(pool, 'participant');
  });
  afterAll(() => pool.end());

  const newEvent = () => publishedEventOf(pool, organizer, { capacity: '5' });

  async function sell(eventId: string): Promise<string> {
    const sale = await purchaseTicket(pool, {
      eventId,
      buyer: { channel: 'web', participantId: participant },
      cardNumber: card('0001'),
    });
    if (!sale.ok) throw new Error(sale.reason);
    return sale.ticket.id;
  }

  /** The job of the ticket is open and overdue again, with the given answer. */
  async function reopen(ticketId: string, outcome: 'approved' | 'declined') {
    const { rowCount } = await pool.query(
      `UPDATE payment_jobs
          SET outcome = $2, processed_at = NULL, due_at = clock_timestamp() - interval '1 second'
        WHERE ticket_id = $1`,
      [ticketId, outcome],
    );
    expect(rowCount).toBe(1);
  }

  const statuses = async (eventId: string) =>
    Object.fromEntries((await ticketRows(pool, eventId)).map((t) => [t.id, t.status]));

  test('X13 F07-C05 late gateway results', async () => {
    const eventId = await newEvent();
    const paid = await sell(eventId);
    expect(await applyPaymentResult(pool, paid)).toBe('applied');
    const waiting = await sell(eventId);

    expect(await cancelEvent(pool, eventId, organizer)).toBe('cancelled');
    const cancelled = { [paid]: 'refunded', [waiting]: 'cancelled' };
    expect(await statuses(eventId)).toEqual(cancelled);
    expect((await ticketRows(pool, eventId)).map((t) => t.processed)).toEqual([true, true]);

    for (const outcome of ['approved', 'declined'] as const) {
      await reopen(paid, outcome);
      await reopen(waiting, outcome);

      const processed = await processDueJobs(pool);

      expect(processed).toHaveLength(2);
      expect(processed).toEqual(
        expect.arrayContaining([
          { ticketId: paid, result: 'ignored' },
          { ticketId: waiting, result: 'ignored' },
        ]),
      );
      expect((await ticketRows(pool, eventId)).map((t) => t.processed)).toEqual([true, true]);
      expect(await statuses(eventId)).toEqual(cancelled);
      expect(await getDashboard(pool, eventId, organizer)).toEqual({
        confirmed: 0,
        pending: 0,
        checkins: 0,
        available: 0,
        revenueCents: 0,
        refunded: 1,
      });
    }
  });

  test('X13 F07-C05 control: the same reopening does apply on an active event', async () => {
    const eventId = await newEvent();
    const ticketId = await sell(eventId);
    await reopen(ticketId, 'approved');

    expect(await processDueJobs(pool)).toEqual([{ ticketId, result: 'applied' }]);
    expect(await statuses(eventId)).toEqual({ [ticketId]: 'confirmed' });
  });
});
