import type { FastifyPluginAsync } from 'fastify';
import { NotFoundError } from '../../web/errors.js';
import { requireRole } from '../../web/guards.js';
import { page, sendHtml } from '../../web/layout.js';
import { requireOwnedEvent } from '../../web/management/ownership.js';
import { cancelEvent } from './service.js';

export const cancellationRoutes: FastifyPluginAsync = async (app) => {
  app.post(
    '/organizer/events/:eventId/cancel',
    { preHandler: requireRole('organizer') },
    async (request, reply) => {
      const event = await requireOwnedEvent(request);
      const result = await cancelEvent(app.pool, event.id, request.user!.id);
      if (result === 'not_found') throw new NotFoundError();
      if (result === 'not_published') {
        const body = `<p>Só um evento publicado pode ser cancelado.</p>
<p><a href="/organizer/events/${event.id}">Voltar à gestão</a></p>`;
        return sendHtml(reply, 409, page('Cancelamento não permitido', body, request.user));
      }
      return reply.redirect(`/organizer/events/${event.id}`, 303);
    },
  );
};
