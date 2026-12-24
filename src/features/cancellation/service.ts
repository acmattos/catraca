import type { Pool } from 'pg';
import { lockOwnedEvent } from '../../db/events.js';
import { withTransaction } from '../../db/tx.js';

/** `not_published`: a draft, or an event already cancelled. */
export type CancelResult = 'cancelled' | 'not_found' | 'not_published';

/**
 * Cancels a published event, for good. Confirmed tickets become refunded, pending ones
 * cancelled, and the open payment jobs are closed, all in one transaction. The event row
 * is locked first, so purchases, payment answers, check-ins and edits queue up behind it.
 */
export function cancelEvent(pool: Pool, eventId: string, ownerId: string): Promise<CancelResult> {
  return withTransaction(pool, async (client): Promise<CancelResult> => {
    const event = await lockOwnedEvent(client, eventId, ownerId);
    if (!event) return 'not_found';
    if (event.status !== 'published') return 'not_published';

    const { rowCount } = await client.query(
      `UPDATE events SET status = 'cancelled'
        WHERE id = $1 AND owner_id = $2 AND status = 'published'`,
      [eventId, ownerId],
    );
    // Throwing rolls back: success means exactly one row, and nothing else runs without it.
    if (rowCount !== 1) throw new Error(`cancellation changed ${rowCount} rows`);

    // Separate statements after the lock: they see every sale committed before it.
    await client.query(
      `UPDATE tickets SET status = 'refunded' WHERE event_id = $1 AND status = 'confirmed'`,
      [eventId],
    );
    await client.query(
      `UPDATE tickets SET status = 'cancelled' WHERE event_id = $1 AND status = 'pending'`,
      [eventId],
    );
    await client.query(
      `UPDATE payment_jobs SET processed_at = clock_timestamp()
        WHERE processed_at IS NULL
          AND ticket_id IN (SELECT id FROM tickets WHERE event_id = $1)`,
      [eventId],
    );
    return 'cancelled';
  });
}
