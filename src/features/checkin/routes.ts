import type { FastifyPluginAsync } from 'fastify';
import { NotFoundError } from '../../web/errors.js';
import { requireRole } from '../../web/guards.js';
import { sendHtml } from '../../web/layout.js';
import { renderManagementPage } from '../../web/management/page.js';
import { checkIn } from './service.js';

export const checkinRoutes: FastifyPluginAsync = async (app) => {
  app.post(
    '/organizer/events/:eventId/check-in',
    { preHandler: requireRole('organizer') },
    async (request, reply) => {
      const { eventId } = request.params as { eventId: string };
      const user = request.user!;
      const { code } = (request.body ?? {}) as { code?: unknown };
      // Ownership is checked inside the transaction of the check-in itself.
      const result = await checkIn(app.pool, { eventId, ownerId: user.id, code });
      if (result.outcome === 'not_found') throw new NotFoundError();
      const html = await renderManagementPage(
        { event: result.event, pool: app.pool, user },
        { checkinResult: result.message },
      );
      return sendHtml(reply, 200, html);
    },
  );
};
