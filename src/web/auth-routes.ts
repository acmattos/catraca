import type { FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import {
  authenticate,
  endSession,
  registerParticipant,
  startSession,
} from '../services/identity.js';
import { escapeHtml, page, sendHtml } from './layout.js';
import { clearSessionCookie, SESSION_COOKIE, setSessionCookie } from './session.js';

type Form = Record<string, unknown>;

/** A request without a body, or with a non-object one, is an empty form. */
function form(body: unknown): Form {
  return typeof body === 'object' && body !== null ? (body as Form) : {};
}

/** Value to put back in a form field. Passwords are never echoed. */
function refill(value: unknown): string {
  return typeof value === 'string' ? escapeHtml(value) : '';
}

function alert(message?: string): string {
  return message ? `<p role="alert">${escapeHtml(message)}</p>` : '';
}

// `novalidate`: the server is the one that validates and answers with the message.
function signupPage(values: Form = {}, message?: string): string {
  return page(
    'Criar conta',
    `${alert(message)}
<form method="post" action="/signup" novalidate>
<p><label>Nome <input name="name" autocomplete="name" value="${refill(values.name)}"></label></p>
<p><label>E-mail <input type="email" name="email" autocomplete="email" value="${refill(values.email)}"></label></p>
<p><label>Senha <input type="password" name="password" autocomplete="new-password"></label></p>
<button type="submit">Criar conta</button>
</form>`,
  );
}

function loginPage(values: Form = {}, message?: string): string {
  return page(
    'Entrar',
    `${alert(message)}
<form method="post" action="/login" novalidate>
<p><label>E-mail <input type="email" name="email" autocomplete="username" value="${refill(values.email)}"></label></p>
<p><label>Senha <input type="password" name="password" autocomplete="current-password"></label></p>
<button type="submit">Entrar</button>
</form>`,
  );
}

export function registerAuthRoutes(app: FastifyInstance, pool: Pool): void {
  app.get('/signup', async (_request, reply) => sendHtml(reply, 200, signupPage()));

  app.post('/signup', async (request, reply) => {
    const values = form(request.body);
    // Only name, e-mail and password are read: a submitted role has no effect.
    const result = await registerParticipant(pool, values);
    if (!result.ok) return sendHtml(reply, 422, signupPage(values, result.message));
    return reply.redirect('/login', 303);
  });

  app.get('/login', async (_request, reply) => sendHtml(reply, 200, loginPage()));

  app.post('/login', async (request, reply) => {
    const values = form(request.body);
    const user = await authenticate(pool, values.email, values.password);
    if (!user) return sendHtml(reply, 401, loginPage(values, 'E-mail ou senha inválidos'));

    setSessionCookie(reply, await startSession(pool, user.id, request.cookies[SESSION_COOKIE]));
    return reply.redirect(user.role === 'organizer' ? '/organizer' : '/account', 303);
  });

  app.post('/logout', async (request, reply) => {
    const token = request.cookies[SESSION_COOKIE];
    if (token) await endSession(pool, token);
    clearSessionCookie(reply);
    return reply.redirect('/', 303);
  });
}
