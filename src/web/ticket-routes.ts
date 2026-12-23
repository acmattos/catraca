import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { listByParticipant } from '../db/tickets.js';
import { isCardNumber } from '../domain/tickets/validation.js';
import { purchaseTicket } from '../services/purchase.js';
import { NotFoundError } from './errors.js';
import { requireRole } from './guards.js';
import { escapeHtml, page, sendHtml } from './layout.js';
import { ticketStatusLabel } from './ticket-labels.js';

/** `eventId` is known to exist here only when the purchase got as far as the seats. */
function refuse(
  request: FastifyRequest,
  reply: FastifyReply,
  status: number,
  message: string,
  eventId?: string,
): FastifyReply {
  const back = eventId
    ? `<p><a href="/events/${encodeURIComponent(eventId)}">Voltar ao evento</a></p>`
    : '';
  const body = `<p role="alert">${escapeHtml(message)}</p>\n${back}`;
  return sendHtml(reply, status, page('Compra não realizada', body, request.user));
}

export function registerTicketRoutes(app: FastifyInstance): void {
  const options = { preHandler: requireRole('participant') };

  app.post('/events/:eventId/purchases', options, async (request, reply) => {
    const { eventId } = request.params as { eventId: string };
    const { cardNumber } = (request.body ?? {}) as Record<string, unknown>;
    // Checked before anything is read or written; the value is never echoed back.
    if (!isCardNumber(cardNumber)) {
      return refuse(request, reply, 422, 'Número de cartão inválido', eventId);
    }

    const result = await purchaseTicket(app.pool, {
      eventId,
      buyer: { channel: 'web', participantId: request.user!.id },
      cardNumber,
    });
    if (result.ok) return reply.redirect('/my-tickets', 303);
    if (result.reason === 'event_not_available') throw new NotFoundError();
    return refuse(request, reply, 409, 'Ingressos esgotados', eventId);
  });

  app.get('/my-tickets', options, async (request, reply) => {
    const user = request.user!;
    // The owner comes from the session only: no parameter selects another participant.
    const tickets = await listByParticipant(app.pool, user.id);
    const rows = tickets.map(
      (ticket) => `<tr data-testid="ticket" data-event-id="${ticket.eventId}" data-code="${ticket.code}" data-status="${ticket.status}">
<td>${escapeHtml(ticket.eventName)}</td>
<td>${ticketStatusLabel(ticket.status)}</td>
<td>${ticket.code}</td>
</tr>`,
    );
    const body = rows.length
      ? `<table>
<thead><tr><th>Evento</th><th>Status</th><th>Código</th></tr></thead>
<tbody>
${rows.join('\n')}
</tbody>
</table>`
      : '<p>Você ainda não comprou ingressos.</p>';
    return sendHtml(reply, 200, page('Meus ingressos', body, user));
  });
}
