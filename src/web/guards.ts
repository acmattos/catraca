import type { FastifyReply, FastifyRequest } from 'fastify';
import type { Role } from '../services/identity.js';
import { page, sendHtml } from './layout.js';

/** preHandler: visitors go to the login page. */
export async function requireUser(request: FastifyRequest, reply: FastifyReply) {
  if (!request.user) return reply.redirect('/login', 303);
}

/** preHandler: visitor -> 303 /login; wrong role -> 403. */
export function requireRole(role: Role) {
  return async (request: FastifyRequest, reply: FastifyReply) => {
    if (!request.user) return reply.redirect('/login', 303);
    if (request.user.role !== role) {
      const body = '<p>Sua conta não tem acesso a esta página.</p>';
      return sendHtml(reply, 403, page('Acesso negado', body, request.user));
    }
  };
}
