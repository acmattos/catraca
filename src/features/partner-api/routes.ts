import type { FastifyPluginAsync } from 'fastify';
import { loadConfig } from '../../config.js';
import { requireApiKey } from './auth.js';
import { handlePartnerError } from './errors.js';
import { registerEventRoutes } from './events.js';
import { registerPurchaseRoutes } from './purchases.js';
import { registerTicketRoutes } from './tickets.js';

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

  registerEventRoutes(app);
  registerTicketRoutes(app);
  registerPurchaseRoutes(app);
};
