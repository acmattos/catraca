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
import { withTransaction } from '../db/tx.js';
import { validateEvent } from '../domain/events/validation.js';
import { newId } from '../domain/ids.js';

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
  | { outcome: 'invalid'; message: string };

/** Locks the event before validating, so later rules can look at it consistently. */
export function updateEvent(
  pool: Pool,
  eventId: string,
  ownerId: string,
  input: Input,
): Promise<UpdateResult> {
  return withTransaction(pool, async (client): Promise<UpdateResult> => {
    if (!(await lockOwnedEvent(client, eventId, ownerId))) return { outcome: 'not_found' };
    const validation = validateEvent(input, new Date());
    if (!validation.ok) return { outcome: 'invalid', message: validation.message };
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

export function publishedEvents(pool: Pool): Promise<EventRecord[]> {
  return listPublished(pool);
}

/** Null for anything the public must not see: unknown, draft or cancelled. */
export async function publishedEvent(pool: Pool, eventId: string): Promise<EventRecord | null> {
  const event = await findEvent(pool, eventId);
  return event?.status === 'published' ? event : null;
}
