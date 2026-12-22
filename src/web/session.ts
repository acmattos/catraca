import type { FastifyInstance, FastifyReply } from 'fastify';
import type { Pool } from 'pg';
import { SESSION_TTL_SECONDS, sessionUser, type User } from '../services/identity.js';

export const SESSION_COOKIE = 'catraca_session';

// No `Secure`: the environment is plain HTTP on localhost.
const COOKIE_OPTIONS = { path: '/', httpOnly: true, sameSite: 'lax' } as const;

declare module 'fastify' {
  interface FastifyRequest {
    /** The authenticated user, or null. Filled by `registerSession`. */
    user: User | null;
  }
}

/** Must run after `@fastify/cookie` has been loaded. */
export function registerSession(app: FastifyInstance, pool: Pool): void {
  app.decorateRequest('user', null);
  app.addHook('onRequest', async (request) => {
    const token = request.cookies[SESSION_COOKIE];
    if (token) request.user = await sessionUser(pool, token);
  });
}

export function setSessionCookie(reply: FastifyReply, token: string): void {
  reply.setCookie(SESSION_COOKIE, token, { ...COOKIE_OPTIONS, maxAge: SESSION_TTL_SECONDS });
}

export function clearSessionCookie(reply: FastifyReply): void {
  reply.clearCookie(SESSION_COOKIE, COOKIE_OPTIONS);
}
