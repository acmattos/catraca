import Fastify, { type FastifyInstance, type FastifyServerOptions } from 'fastify';
import type { Pool } from 'pg';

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

  return app;
}
