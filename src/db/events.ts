import type { EventData } from '../domain/events/validation.js';
import type { Queryable } from './queryable.js';

export type EventStatus = 'draft' | 'published' | 'cancelled';

export interface EventRecord extends EventData {
  id: string;
  ownerId: string;
  status: EventStatus;
}

const COLUMNS = `id, owner_id AS "ownerId", name, starts_at AS "startsAt", location, capacity,
  price_cents AS "priceCents", status`;

/** IDs come from URLs, and PostgreSQL rejects NUL in a text parameter. */
const impossible = (id: string) => id.includes('\0');

export async function findEvent(db: Queryable, id: string): Promise<EventRecord | null> {
  if (impossible(id)) return null;
  const { rows } = await db.query<EventRecord>(`SELECT ${COLUMNS} FROM events WHERE id = $1`, [id]);
  return rows[0] ?? null;
}

export async function findOwnedEvent(
  db: Queryable,
  id: string,
  ownerId: string,
): Promise<EventRecord | null> {
  if (impossible(id)) return null;
  const { rows } = await db.query<EventRecord>(
    `SELECT ${COLUMNS} FROM events WHERE id = $1 AND owner_id = $2`,
    [id, ownerId],
  );
  return rows[0] ?? null;
}

/** Locks the row until the transaction ends: the first lock of anything that sells. */
export async function lockEvent(db: Queryable, id: string): Promise<EventRecord | null> {
  if (impossible(id)) return null;
  const { rows } = await db.query<EventRecord>(
    `SELECT ${COLUMNS} FROM events WHERE id = $1 FOR UPDATE`,
    [id],
  );
  return rows[0] ?? null;
}

/** Like `findOwnedEvent`, but locks the row until the transaction ends. */
export async function lockOwnedEvent(
  db: Queryable,
  id: string,
  ownerId: string,
): Promise<EventRecord | null> {
  if (impossible(id)) return null;
  const { rows } = await db.query<EventRecord>(
    `SELECT ${COLUMNS} FROM events WHERE id = $1 AND owner_id = $2 FOR UPDATE`,
    [id, ownerId],
  );
  return rows[0] ?? null;
}

export async function listOwned(db: Queryable, ownerId: string): Promise<EventRecord[]> {
  const { rows } = await db.query<EventRecord>(
    `SELECT ${COLUMNS} FROM events WHERE owner_id = $1 ORDER BY starts_at, created_at`,
    [ownerId],
  );
  return rows;
}

export async function listPublished(db: Queryable): Promise<EventRecord[]> {
  const { rows } = await db.query<EventRecord>(
    `SELECT ${COLUMNS} FROM events WHERE status = 'published' ORDER BY starts_at, created_at`,
  );
  return rows;
}

export async function insertDraft(
  db: Queryable,
  id: string,
  ownerId: string,
  data: EventData,
): Promise<void> {
  await db.query(
    `INSERT INTO events (id, owner_id, name, starts_at, location, capacity, price_cents, status)
     VALUES ($1, $2, $3, $4, $5, $6, $7, 'draft')`,
    [id, ownerId, data.name, data.startsAt, data.location, data.capacity, data.priceCents],
  );
}

/** Returns the number of rows changed: the owner is part of the condition. */
export async function updateOwned(
  db: Queryable,
  id: string,
  ownerId: string,
  data: EventData,
): Promise<number> {
  const { rowCount } = await db.query(
    `UPDATE events SET name = $3, starts_at = $4, location = $5, capacity = $6, price_cents = $7
      WHERE id = $1 AND owner_id = $2`,
    [id, ownerId, data.name, data.startsAt, data.location, data.capacity, data.priceCents],
  );
  return rowCount ?? 0;
}

/** Returns the number of rows changed: only an owned draft can be published. */
export async function publishDraft(db: Queryable, id: string, ownerId: string): Promise<number> {
  const { rowCount } = await db.query(
    `UPDATE events SET status = 'published'
      WHERE id = $1 AND owner_id = $2 AND status = 'draft'`,
    [id, ownerId],
  );
  return rowCount ?? 0;
}
