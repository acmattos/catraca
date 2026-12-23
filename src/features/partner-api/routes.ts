import type { FastifyPluginAsync } from 'fastify';
import { loadConfig } from '../../config.js';
import { isCardNumber } from '../../domain/tickets/validation.js';
import { requireApiKey } from './auth.js';
import { handlePartnerError, sendError } from './errors.js';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const EMAIL_MAX_LENGTH = 254;

/** Checked by hand: the Fastify validator would coerce types and answer its own format. */
function isPurchaseBody(body: unknown): body is { buyerEmail: string; cardNumber: string } {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return false;
  const { buyerEmail, cardNumber } = body as Record<string, unknown>;
  return (
    typeof buyerEmail === 'string' &&
    buyerEmail.length <= EMAIL_MAX_LENGTH &&
    EMAIL.test(buyerEmail) &&
    typeof cardNumber === 'string' &&
    isCardNumber(cardNumber)
  );
}

/**
 * Registered under `/api/partner`. Errors are decided in this order: key, body, event,
 * seat. The last two come from `purchaseTicket`.
 *
 * IDs are matched by wildcards: a named parameter is limited to 100 characters by the
 * router, and a longer ID would get a 404 without even asking for the key.
 */
export const partnerApiRoutes: FastifyPluginAsync = async (app) => {
  app.addHook('onRequest', requireApiKey(loadConfig(process.env).partnerApiKey));
  app.setErrorHandler(handlePartnerError);

  // JSON only: the form and text parsers inherited from the site are dropped here.
  app.removeAllContentTypeParsers();
  app.addContentTypeParser(
    'application/json',
    { parseAs: 'string' },
    app.getDefaultJsonParser('error', 'error'),
  );

  // Skeleton until F04-S02.
  app.get('/events', async (_request, reply) => sendError(reply, 'not_implemented'));
  app.get('/tickets/*', async (_request, reply) => sendError(reply, 'not_implemented'));

  // POST /events/{eventId}/purchases
  app.post<{ Params: { '*': string } }>('/events/*', async (request, reply) => {
    if (!request.params['*'].endsWith('/purchases')) return reply.callNotFound();
    if (!isPurchaseBody(request.body)) return sendError(reply, 'invalid_request');
    // Skeleton until F04-S03: nothing is sold, so event and seat are not checked yet.
    return sendError(reply, 'not_implemented');
  });
};
