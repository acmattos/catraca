import type { Pool } from 'pg';
import type { EventStatus } from '../../db/events.js';
import { availableSeats } from '../../domain/tickets/occupancy.js';

export interface Dashboard {
  confirmed: number;
  pending: number;
  checkins: number;
  available: number;
  /** Sum of the price paid by the confirmed tickets, in cents. */
  revenueCents: number;
  refunded: number;
}

interface Row {
  capacity: number;
  status: EventStatus;
  confirmed: number;
  pending: number;
  checkins: number;
  /** `sum` of integers is a bigint, which the driver returns as text. */
  revenue: string;
  refunded: number;
}

/**
 * The indicators of one event, both channels together, or null when the event does not
 * exist or belongs to someone else. One statement: a consistent snapshot without locks.
 */
export async function getDashboard(
  pool: Pool,
  eventId: string,
  ownerId: string,
): Promise<Dashboard | null> {
  // IDs come from URLs, and PostgreSQL rejects NUL in a text parameter.
  if (eventId.includes('\0')) return null;
  const { rows } = await pool.query<Row>(
    `SELECT e.capacity, e.status,
            count(*) FILTER (WHERE t.status = 'confirmed')::int AS confirmed,
            count(*) FILTER (WHERE t.status = 'pending')::int AS pending,
            count(*) FILTER (WHERE t.status = 'confirmed' AND t.checked_in_at IS NOT NULL)::int
              AS checkins,
            COALESCE(sum(t.price_cents) FILTER (WHERE t.status = 'confirmed'), 0) AS revenue,
            count(*) FILTER (WHERE t.status = 'refunded')::int AS refunded
       FROM events e
       LEFT JOIN tickets t ON t.event_id = e.id
      WHERE e.id = $1 AND e.owner_id = $2
      GROUP BY e.id`,
    [eventId, ownerId],
  );
  const row = rows[0];
  if (!row) return null;
  const { confirmed, pending, checkins, refunded } = row;
  return {
    confirmed,
    pending,
    checkins,
    available: availableSeats(row, confirmed + pending),
    revenueCents: Number(row.revenue),
    refunded,
  };
}
