import type { Queryable } from '../../db/queryable.js';

export interface ListedEvent {
  id: string;
  name: string;
  startsAt: Date;
  priceCents: number;
  capacity: number;
  status: 'published';
  /** Pending plus confirmed tickets. */
  occupied: number;
}

/**
 * Events and their occupation in one statement, so both are read from the same snapshot.
 * For display only: the sale itself recounts under the lock.
 */
export async function listPublishedWithOccupied(db: Queryable): Promise<ListedEvent[]> {
  const { rows } = await db.query<ListedEvent>(
    `SELECT e.id, e.name, e.starts_at AS "startsAt", e.price_cents AS "priceCents",
            e.capacity, e.status, count(t.id)::int AS occupied
       FROM events e
       LEFT JOIN tickets t ON t.event_id = e.id AND t.status IN ('pending', 'confirmed')
      WHERE e.status = 'published'
      GROUP BY e.id
      ORDER BY e.starts_at, e.created_at, e.id`,
  );
  return rows;
}
