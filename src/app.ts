import cookie from '@fastify/cookie';
import formbody from '@fastify/formbody';
import Fastify, { type FastifyInstance, type FastifyServerOptions } from 'fastify';
import type { Pool } from 'pg';
import { cancellationRoutes } from './features/cancellation/routes.js';
import { checkinRoutes } from './features/checkin/routes.js';
import { partnerApiRoutes } from './features/partner-api/routes.js';
import { registerAccountRoutes } from './web/account-routes.js';
import { registerAuthRoutes } from './web/auth-routes.js';
import { registerErrorPage } from './web/errors.js';
import { registerManagementRoutes } from './web/management/routes.js';
import { registerOrganizerRoutes } from './web/organizer-routes.js';
import { registerSession } from './web/session.js';
import { registerStorefrontRoutes } from './web/storefront-routes.js';
import { registerTicketRoutes } from './web/ticket-routes.js';

declare module 'fastify' {
  interface FastifyInstance {
    pool: Pool;
  }
}

export interface AppOptions {
  pool: Pool;
  logger?: FastifyServerOptions['logger'];
}

export function buildApp({ pool, logger = false }: AppOptions): FastifyInstance {
  const app = Fastify({ logger, forceCloseConnections: 'idle' });

  // Polled every few seconds by the container healthcheck: only problems are logged.
  app.get('/health', { logLevel: 'warn' }, async (request, reply) => {
    try {
      await pool.query('SELECT 1');
      return { status: 'ok' };
    } catch (error) {
      request.log.warn({ err: error }, 'database unavailable');
      return reply.code(503).send({ status: 'unavailable' });
    }
  });

  app.decorate('pool', pool);
  registerErrorPage(app);
  app.register(cookie);
  app.register(formbody);
  // The session hook reads the cookies, so it comes after the plugins are loaded.
  app.after(() => {
    registerSession(app, pool);
    registerAuthRoutes(app, pool);
    registerAccountRoutes(app);
    registerOrganizerRoutes(app);
    registerManagementRoutes(app);
    registerStorefrontRoutes(app);
    registerTicketRoutes(app);
    app.register(partnerApiRoutes, { prefix: '/api/partner' });
    app.register(checkinRoutes);
    app.register(cancellationRoutes);
  });

  return app;
}
