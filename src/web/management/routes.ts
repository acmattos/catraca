import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { publishEvent, updateEvent, type EventRecord } from '../../services/events.js';
import { NotFoundError } from '../errors.js';
import { requireRole } from '../guards.js';
import { page, sendHtml } from '../layout.js';
import { requireOwnedEvent } from './ownership.js';
import { renderManagementPage } from './page.js';
import type { ManagementContext } from './sections.js';

const URL = '/organizer/events/:eventId';

export function registerManagementRoutes(app: FastifyInstance): void {
  const options = { preHandler: requireRole('organizer') };

  async function send(
    request: FastifyRequest,
    reply: FastifyReply,
    status: number,
    event: EventRecord,
    edit?: ManagementContext['edit'],
  ) {
    const ctx = { event, pool: request.server.pool, user: request.user!, edit };
    return sendHtml(reply, status, await renderManagementPage(ctx));
  }

  app.get(URL, options, async (request, reply) =>
    send(request, reply, 200, await requireOwnedEvent(request)),
  );

  app.post(URL, options, async (request, reply) => {
    const event = await requireOwnedEvent(request);
    const values = (request.body ?? {}) as Record<string, unknown>;
    const result = await updateEvent(request.server.pool, event.id, request.user!.id, values);
    if (result.outcome === 'not_found') throw new NotFoundError();
    if (result.outcome === 'cancelled') {
      const body = `<p>Um evento cancelado não pode ser editado.</p>
<p><a href="/organizer/events/${event.id}">Voltar à gestão</a></p>`;
      return sendHtml(reply, 409, page('Evento cancelado', body, request.user));
    }
    if (result.outcome === 'invalid') {
      return send(request, reply, 422, event, { values, message: result.message });
    }
    if (result.outcome === 'below_occupied') {
      return send(request, reply, 409, event, { values, message: result.message });
    }
    return reply.redirect(`/organizer/events/${event.id}`, 303);
  });

  app.post(`${URL}/publish`, options, async (request, reply) => {
    const event = await requireOwnedEvent(request);
    const result = await publishEvent(request.server.pool, event.id, request.user!.id);
    if (result === 'not_found') throw new NotFoundError();
    if (result === 'not_draft') {
      const body = `<p>Só um evento em rascunho pode ser publicado.</p>
<p><a href="/organizer/events/${event.id}">Voltar à gestão</a></p>`;
      return sendHtml(reply, 409, page('Publicação não permitida', body, request.user));
    }
    return reply.redirect(`/organizer/events/${event.id}`, 303);
  });
}
