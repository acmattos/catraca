import type { FastifyInstance } from 'fastify';
import { requireRole } from './guards.js';
import { escapeHtml, page, sendHtml } from './layout.js';

export function registerOrganizerRoutes(app: FastifyInstance): void {
  // Entry of the organizer area; event management is added by F02.
  app.get('/organizer', { preHandler: requireRole('organizer') }, async (request, reply) => {
    const user = request.user!;
    const body = `<p>Você entrou como ${escapeHtml(user.name)}.</p>`;
    return sendHtml(reply, 200, page('Área do organizador', body, user));
  });
}
