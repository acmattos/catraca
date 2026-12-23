import type { FastifyInstance } from 'fastify';
import { findTicketById } from '../../db/tickets.js';

/** GET /tickets/{ticketId}: a ticket sold on any channel. */
export function registerTicketRoutes(app: FastifyInstance): void {
  // A wildcard for the reason given in routes.ts. Unknown IDs of any shape end up here.
  app.get<{ Params: { '*': string } }>('/tickets/*', async (request, reply) => {
    const ticket = await findTicketById(app.pool, request.params['*']);
    if (!ticket) return reply.code(404).send({ error: 'ticket_not_found' });
    const { id, code, eventId, status, checkedIn } = ticket;
    return { ticketId: id, code, eventId, status, checkedIn };
  });
}
