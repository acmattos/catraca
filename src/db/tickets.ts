import type { PaymentOutcome } from '../domain/payments/gateway.js';
import type { Queryable } from './queryable.js';

export type TicketStatus = 'pending' | 'confirmed' | 'declined' | 'cancelled' | 'refunded';

export type Buyer =
  | { channel: 'web'; participantId: string }
  | { channel: 'partner'; email: string };

export interface TicketRecord {
  id: string;
  code: string;
  eventId: string;
  channel: 'web' | 'partner';
  participantId: string | null;
  buyerEmail: string | null;
  priceCents: number;
  status: TicketStatus;
  checkedIn: boolean;
  createdAt: Date;
}

const COLUMNS = `t.id, t.code, t.event_id AS "eventId", t.channel,
  t.participant_id AS "participantId", t.buyer_email AS "buyerEmail",
  t.price_cents AS "priceCents", t.status, t.checked_in_at IS NOT NULL AS "checkedIn",
  t.created_at AS "createdAt"`;

/** Values come from URLs, and PostgreSQL rejects NUL in a text parameter. */
const impossible = (value: string) => value.includes('\0');

async function findTicket(
  db: Queryable,
  column: 'id' | 'code',
  value: string,
): Promise<TicketRecord | null> {
  if (impossible(value)) return null;
  const { rows } = await db.query<TicketRecord>(
    `SELECT ${COLUMNS} FROM tickets t WHERE t.${column} = $1`,
    [value],
  );
  return rows[0] ?? null;
}

export function findTicketById(db: Queryable, id: string): Promise<TicketRecord | null> {
  return findTicket(db, 'id', id);
}

export function findTicketByCode(db: Queryable, code: string): Promise<TicketRecord | null> {
  return findTicket(db, 'code', code);
}

/** Newest first. */
export async function listByParticipant(
  db: Queryable,
  participantId: string,
): Promise<Array<TicketRecord & { eventName: string }>> {
  const { rows } = await db.query<TicketRecord & { eventName: string }>(
    `SELECT ${COLUMNS}, e.name AS "eventName"
       FROM tickets t JOIN events e ON e.id = t.event_id
      WHERE t.participant_id = $1
      ORDER BY t.created_at DESC, t.id`,
    [participantId],
  );
  return rows;
}

/**
 * Pending plus confirmed. To decide on a sale or on the capacity, call it inside the
 * transaction, in a statement issued after the event row has been locked.
 */
export async function occupiedSeats(client: Queryable, eventId: string): Promise<number> {
  const { rows } = await client.query<{ n: number }>(
    `SELECT count(*)::int AS n FROM tickets
      WHERE event_id = $1 AND status IN ('pending', 'confirmed')`,
    [eventId],
  );
  return rows[0]!.n;
}

/** The same count for several events at once; events without tickets are absent. */
export async function occupiedSeatsByEvent(
  db: Queryable,
  eventIds: string[],
): Promise<Map<string, number>> {
  const { rows } = await db.query<{ eventId: string; n: number }>(
    `SELECT event_id AS "eventId", count(*)::int AS n FROM tickets
      WHERE event_id = ANY($1) AND status IN ('pending', 'confirmed')
      GROUP BY event_id`,
    [eventIds],
  );
  return new Map(rows.map((row) => [row.eventId, row.n]));
}

/** Returns false, inserting nothing, when the code is already taken. */
export async function insertPendingTicket(
  db: Queryable,
  ticket: { id: string; code: string; eventId: string; buyer: Buyer; priceCents: number },
): Promise<boolean> {
  const { id, code, eventId, buyer, priceCents } = ticket;
  const { rowCount } = await db.query(
    `INSERT INTO tickets
       (id, code, event_id, channel, participant_id, buyer_email, price_cents, status)
     VALUES ($1, $2, $3, $4, $5, $6, $7, 'pending')
     ON CONFLICT (code) DO NOTHING`,
    [
      id,
      code,
      eventId,
      buyer.channel,
      buyer.channel === 'web' ? buyer.participantId : null,
      buyer.channel === 'partner' ? buyer.email : null,
      priceCents,
    ],
  );
  return rowCount === 1;
}

/** `clock_timestamp()`: `now()` would discount the time spent waiting for the lock. */
export async function insertPaymentJob(
  db: Queryable,
  ticketId: string,
  outcome: PaymentOutcome,
  delayMs: number,
): Promise<void> {
  await db.query(
    `INSERT INTO payment_jobs (ticket_id, outcome, due_at)
     VALUES ($1, $2, clock_timestamp() + $3::double precision * interval '1 millisecond')`,
    [ticketId, outcome, delayMs],
  );
}

/** Ticket IDs of the unprocessed jobs that are due, oldest due date first. */
export async function listDueJobs(db: Queryable): Promise<string[]> {
  const { rows } = await db.query<{ ticketId: string }>(
    `SELECT ticket_id AS "ticketId" FROM payment_jobs
      WHERE processed_at IS NULL AND due_at <= clock_timestamp()
      ORDER BY due_at`,
  );
  return rows.map((row) => row.ticketId);
}

export async function findOpenJobOutcome(
  db: Queryable,
  ticketId: string,
): Promise<PaymentOutcome | null> {
  const { rows } = await db.query<{ outcome: PaymentOutcome }>(
    'SELECT outcome FROM payment_jobs WHERE ticket_id = $1 AND processed_at IS NULL',
    [ticketId],
  );
  return rows[0]?.outcome ?? null;
}

/** Returns false when the ticket had already left `pending`. */
export async function resolvePendingTicket(
  db: Queryable,
  ticketId: string,
  status: 'confirmed' | 'declined',
): Promise<boolean> {
  const { rowCount } = await db.query(
    `UPDATE tickets SET status = $2 WHERE id = $1 AND status = 'pending'`,
    [ticketId, status],
  );
  return rowCount === 1;
}

export async function finishJob(db: Queryable, ticketId: string): Promise<void> {
  await db.query('UPDATE payment_jobs SET processed_at = clock_timestamp() WHERE ticket_id = $1', [
    ticketId,
  ]);
}
