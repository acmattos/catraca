import type { Pool } from 'pg';
import {
  findEvent,
  insertDraft,
  listOwned,
  listPublished,
  lockOwnedEvent,
  publishDraft,
  updateOwned,
  type EventRecord,
} from '../db/events.js';
import { occupiedSeats, occupiedSeatsByEvent } from '../db/tickets.js';
import { withTransaction } from '../db/tx.js';
import { validateEvent } from '../domain/events/validation.js';
import { newId } from '../domain/ids.js';
import { availableSeats } from '../domain/tickets/occupancy.js';

export type { EventRecord, EventStatus } from '../db/events.js';

type Input = Record<string, unknown>;

export type CreateResult = { ok: true; id: string } | { ok: false; message: string };

export async function createEvent(pool: Pool, ownerId: string, input: Input): Promise<CreateResult> {
  const validation = validateEvent(input, new Date());
  if (!validation.ok) return validation;
  const id = newId('evt');
  await insertDraft(pool, id, ownerId, validation.data);
  return { ok: true, id };
}

export type UpdateResult =
  | { outcome: 'updated' }
  | { outcome: 'not_found' }
  | { outcome: 'cancelled' }
  | { outcome: 'invalid'; message: string }
  | { outcome: 'below_occupied'; message: string };

/** Locks the event first, so no purchase can slip in between the count and the update. */
export function updateEvent(
  pool: Pool,
  eventId: string,
  ownerId: string,
  input: Input,
): Promise<UpdateResult> {
  return withTransaction(pool, async (client): Promise<UpdateResult> => {
    const event = await lockOwnedEvent(client, eventId, ownerId);
    if (!event) return { outcome: 'not_found' };
    // Read under the lock: a cancelled event never changes again, whatever the input.
    if (event.status === 'cancelled') return { outcome: 'cancelled' };
    const validation = validateEvent(input, new Date());
    if (!validation.ok) return { outcome: 'invalid', message: validation.message };
    if (validation.data.capacity < (await occupiedSeats(client, eventId))) {
      const message = 'A lotação não pode ficar menor que as vagas ocupadas';
      return { outcome: 'below_occupied', message };
    }
    const changed = await updateOwned(client, eventId, ownerId, validation.data);
    if (changed !== 1) throw new Error(`event update changed ${changed} rows`);
    return { outcome: 'updated' };
  });
}

export type PublishResult = 'published' | 'not_found' | 'not_draft';

export function publishEvent(pool: Pool, eventId: string, ownerId: string): Promise<PublishResult> {
  return withTransaction(pool, async (client): Promise<PublishResult> => {
    const event = await lockOwnedEvent(client, eventId, ownerId);
    if (!event) return 'not_found';
    if (event.status !== 'draft') return 'not_draft';
    // Throwing rolls back: success means exactly one row.
    const changed = await publishDraft(client, eventId, ownerId);
    if (changed !== 1) throw new Error(`publication changed ${changed} rows`);
    return 'published';
  });
}

export function ownedEvents(pool: Pool, ownerId: string): Promise<EventRecord[]> {
  return listOwned(pool, ownerId);
}

export type PublicEvent = EventRecord & { availableSeats: number };

/** For display only: the sale itself recounts under the lock. */
async function withSeats(pool: Pool, events: EventRecord[]): Promise<PublicEvent[]> {
  const occupied = await occupiedSeatsByEvent(
    pool,
    events.map((event) => event.id),
  );
  return events.map((event) => ({
    ...event,
    availableSeats: availableSeats(event, occupied.get(event.id) ?? 0),
  }));
}

export async function publishedEvents(pool: Pool): Promise<PublicEvent[]> {
  return withSeats(pool, await listPublished(pool));
}

/** Null for anything the public must not see: unknown, draft or cancelled. */
export async function publishedEvent(pool: Pool, eventId: string): Promise<PublicEvent | null> {
  const event = await findEvent(pool, eventId);
  if (event?.status !== 'published') return null;
  return (await withSeats(pool, [event]))[0]!;
}
