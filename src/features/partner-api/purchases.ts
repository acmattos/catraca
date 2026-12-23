import type { FastifyInstance } from 'fastify';
import { isValidEmail } from '../../domain/identity/email.js';
import { isCardNumber } from '../../domain/tickets/validation.js';
import { purchaseTicket } from '../../services/purchase.js';
import { sendError } from './errors.js';

/** Checked by hand: the Fastify validator would coerce types and answer its own format. */
function isPurchaseBody(body: unknown): body is { buyerEmail: string; cardNumber: string } {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return false;
  const { buyerEmail, cardNumber } = body as Record<string, unknown>;
  return (
    typeof buyerEmail === 'string' &&
    // As received, not normalized. It also enforces the 254 characters.
    isValidEmail(buyerEmail) &&
    typeof cardNumber === 'string' &&
    isCardNumber(cardNumber)
  );
}

/**
 * POST /events/{eventId}/purchases. The sale has no account, even when the e-mail belongs
 * to one. It answers once the seat is reserved; the worker resolves the payment later.
 */
export function registerPurchaseRoutes(app: FastifyInstance): void {
  // A wildcard for the reason given in routes.ts.
  app.post<{ Params: { '*': string } }>('/events/*', async (request, reply) => {
    const eventId = /^(.*)\/purchases$/s.exec(request.params['*'])?.[1];
    if (eventId === undefined) return reply.callNotFound();
    if (!isPurchaseBody(request.body)) return sendError(reply, 'invalid_request');

    const { buyerEmail, cardNumber } = request.body;
    const sale = await purchaseTicket(app.pool, {
      eventId,
      buyer: { channel: 'partner', email: buyerEmail },
      cardNumber,
    });
    if (!sale.ok) return sendError(reply, sale.reason);

    const { id, code, status } = sale.ticket;
    return reply.code(202).send({ ticketId: id, code, status });
  });
}
