import type { FastifyReply } from 'fastify';
import type { User } from '../services/identity.js';

const ENTITIES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

/** Every dynamic value that goes into HTML must pass through here. */
export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => ENTITIES[char] as string);
}

function navigation(user: User | null): string {
  const home = '<a href="/">Eventos</a> ';
  if (!user) return `${home}<a href="/login">Entrar</a> <a href="/signup">Criar conta</a>`;
  const organizer =
    user.role === 'organizer' ? '<a href="/organizer">Área do organizador</a> ' : '';
  const participant = user.role === 'participant' ? '<a href="/my-tickets">Meus ingressos</a> ' : '';
  return `${home}${organizer}${participant}<a href="/account">Minha conta</a>
<form method="post" action="/logout"><button type="submit">Sair</button></form>`;
}

/** `title` is plain text; `body` is trusted HTML whose values are already escaped. */
export function page(title: string, body: string, user: User | null = null): string {
  return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)} | Catraca</title>
</head>
<body>
<nav>${navigation(user)}</nav>
<main>
<h1>${escapeHtml(title)}</h1>
${body}
</main>
</body>
</html>
`;
}

export function sendHtml(reply: FastifyReply, status: number, html: string): FastifyReply {
  return reply.code(status).type('text/html; charset=utf-8').send(html);
}
