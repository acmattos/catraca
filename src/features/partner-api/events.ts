import type { FastifyInstance } from 'fastify';
import { toLocalDateTime, UTC_OFFSET } from '../../domain/events/time.js';
import { availableSeats } from '../../domain/tickets/occupancy.js';
import { listPublishedWithOccupied } from './query.js';

/** `AAAA-MM-DDTHH:MM:SS-03:00`. The offset is in whole hours, so the seconds are UTC's. */
const formatStartsAt = (date: Date) =>
  `${toLocalDateTime(date)}:${date.toISOString().slice(17, 19)}${UTC_OFFSET}`;

/** GET /events: published events by start, with the seats shown by the storefront. */
export function registerEventRoutes(app: FastifyInstance): void {
  app.get('/events', async () =>
    (await listPublishedWithOccupied(app.pool)).map((event) => ({
      id: event.id,
      name: event.name,
      startsAt: formatStartsAt(event.startsAt),
      priceCents: event.priceCents,
      availableSeats: availableSeats(event, event.occupied),
    })),
  );
}
