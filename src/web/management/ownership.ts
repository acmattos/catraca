import type { FastifyRequest } from 'fastify';
import { findOwnedEvent } from '../../db/events.js';
import type { EventRecord } from '../../services/events.js';
import { NotFoundError } from '../errors.js';

/**
 * The event of `:eventId`, only for its owner. An unknown event and someone else's
 * event are the same 404. Use it in every route under the management URL.
 */
export async function requireOwnedEvent(request: FastifyRequest): Promise<EventRecord> {
  const { eventId } = request.params as { eventId: string };
  const user = request.user;
  if (user?.role !== 'organizer') throw new NotFoundError();
  const event = await findOwnedEvent(request.server.pool, eventId, user.id);
  if (!event) throw new NotFoundError();
  return event;
}
