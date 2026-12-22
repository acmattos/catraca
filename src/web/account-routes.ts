import type { FastifyInstance } from 'fastify';
import { requireUser } from './guards.js';
import { escapeHtml, page, sendHtml } from './layout.js';

export function registerAccountRoutes(app: FastifyInstance): void {
  app.get('/account', { preHandler: requireUser }, async (request, reply) => {
    const user = request.user!;
    const body = `<dl>
<dt>Nome</dt><dd data-field="name">${escapeHtml(user.name)}</dd>
<dt>E-mail</dt><dd data-field="email">${escapeHtml(user.email)}</dd>
<dt>Papel</dt><dd data-field="role">${escapeHtml(user.role)}</dd>
</dl>`;
    return sendHtml(reply, 200, page('Minha conta', body, user));
  });
}
