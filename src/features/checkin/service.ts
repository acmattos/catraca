import type { Pool } from 'pg';
import { lockOwnedEvent, type EventRecord } from '../../db/events.js';
import type { Queryable } from '../../db/queryable.js';
import { withTransaction } from '../../db/tx.js';
import {
  resolveCheckInMessage,
  type CheckInMessage,
  type CheckInTicket,
} from '../../domain/checkin/message.js';

export type { CheckInMessage } from '../../domain/checkin/message.js';

export interface CheckInRequest {
  eventId: string;
  ownerId: string;
  /** As typed: anything that is not a string matches no ticket. */
  code: unknown;
}

/** `not_found`: the event does not exist or belongs to someone else, so there is no message. */
export type CheckInResult =
  | { outcome: 'not_found' }
  | { outcome: 'checked'; event: EventRecord; message: CheckInMessage };

/** Code and event together: a ticket of another event looks exactly like a missing one. */
async function findEventTicket(
  db: Queryable,
  eventId: string,
  code: string,
): Promise<(CheckInTicket & { id: string }) | null> {
  // PostgreSQL rejects NUL in a text parameter.
  if (code.includes('\0')) return null;
  const { rows } = await db.query<CheckInTicket & { id: string }>(
    `SELECT id, status, checked_in_at IS NOT NULL AS "checkedIn"
       FROM tickets WHERE code = $1 AND event_id = $2`,
    [code, eventId],
  );
  return rows[0] ?? null;
}

export function checkIn(
  pool: Pool,
  { eventId, ownerId, code }: CheckInRequest,
): Promise<CheckInResult> {
  const normalized = typeof code === 'string' ? code.trim().toUpperCase() : '';

  return withTransaction(pool, async (client): Promise<CheckInResult> => {
    // Attempts on one event queue up here: the ticket is read only after the lock.
    const event = await lockOwnedEvent(client, eventId, ownerId);
    if (!event) return { outcome: 'not_found' };

    const ticket = await findEventTicket(client, eventId, normalized);
    const message = resolveCheckInMessage(event, ticket);
    if (ticket && message === 'Entrada liberada') {
      // Throwing rolls back: an admission means exactly one row.
      const { rowCount } = await client.query(
        `UPDATE tickets SET checked_in_at = clock_timestamp()
          WHERE id = $1 AND status = 'confirmed' AND checked_in_at IS NULL`,
        [ticket.id],
      );
      if (rowCount !== 1) throw new Error(`check-in changed ${rowCount} rows`);
    }
    return { outcome: 'checked', event, message };
  });
}
