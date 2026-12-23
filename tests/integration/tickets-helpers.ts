import type { Pool } from 'pg';
import { newId } from '../../src/domain/ids.js';
import { createEvent, publishEvent } from '../../src/services/events.js';
import { processDueJobs } from '../../src/services/payments.js';
import { eventFields } from './events-helpers.js';

export const card = (ending: string) => `400000000000${ending}`;

export async function userId(pool: Pool, name: string): Promise<string> {
  const { rows } = await pool.query<{ id: string }>('SELECT id FROM users WHERE email = $1', [
    `${name}@catraca.test`,
  ]);
  return rows[0]!.id;
}

export async function publishedEventOf(
  pool: Pool,
  ownerId: string,
  fields: Partial<typeof eventFields> = {},
): Promise<string> {
  const created = await createEvent(pool, ownerId, { ...eventFields, ...fields });
  if (!created.ok) throw new Error(created.message);
  await publishEvent(pool, created.id, ownerId);
  return created.id;
}

export async function ticketRows(pool: Pool, eventId: string) {
  const { rows } = await pool.query<{
    id: string;
    code: string;
    status: string;
    price_cents: number;
    channel: string;
    participant_id: string | null;
    buyer_email: string | null;
    checked_in_at: Date | null;
    processed: boolean;
    outcome: string;
  }>(
    `SELECT t.*, j.processed_at IS NOT NULL AS processed, j.outcome
       FROM tickets t JOIN payment_jobs j ON j.ticket_id = t.id
      WHERE t.event_id = $1 ORDER BY t.created_at`,
    [eventId],
  );
  return rows;
}

/** Counted from the tickets alone, independently of the code under test. */
export async function occupied(pool: Pool, eventId: string): Promise<number> {
  const { rows } = await pool.query<{ n: number }>(
    `SELECT count(*)::int AS n FROM tickets
      WHERE event_id = $1 AND status IN ('pending', 'confirmed')`,
    [eventId],
  );
  return rows[0]!.n;
}

/** A pending ticket written directly, to control what happens while a lock is held. */
export async function insertPendingRow(
  db: { query: Pool['query'] },
  eventId: string,
  participantId: string,
  code: string,
) {
  await db.query(
    `INSERT INTO tickets (id, code, event_id, channel, participant_id, price_cents, status)
     VALUES ($1, $2, $3, 'web', $4, 10000, 'pending')`,
    [newId('tkt'), code, eventId, participantId],
  );
}

/** Resolves once `count` backends of this database are waiting on a lock. */
export async function waitForLockWaiters(pool: Pool, count: number): Promise<void> {
  for (let attempt = 0; attempt < 500; attempt += 1) {
    const { rows } = await pool.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM pg_stat_activity
        WHERE datname = current_database() AND wait_event_type = 'Lock'`,
    );
    if (rows[0]!.n >= count) return;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error(`fewer than ${count} backends waiting on a lock`);
}

/** Runs worker cycles until `done` holds. */
export async function runWorkerUntil(pool: Pool, done: () => Promise<boolean>): Promise<void> {
  const deadline = Date.now() + 10_000;
  while (!(await done())) {
    if (Date.now() > deadline) throw new Error('payments not resolved in time');
    await processDueJobs(pool);
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}
