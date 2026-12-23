import type { FastifyError, FastifyInstance } from 'fastify';
import { page, sendHtml } from './layout.js';

/** Answered as a 404 page that says nothing about what was asked for. */
export class NotFoundError extends Error {
  readonly statusCode = 404;
}

/** Unexpected failures get a generic page; details go only to the log. */
export function registerErrorPage(app: FastifyInstance): void {
  app.setErrorHandler<FastifyError>((error, request, reply) => {
    const status = error.statusCode && error.statusCode < 500 ? error.statusCode : 500;
    if (status === 500) request.log.error({ err: error }, 'request failed');
    const titles: Record<number, string> = { 404: 'Página não encontrada', 500: 'Erro inesperado' };
    const title = titles[status] ?? 'Requisição inválida';
    return sendHtml(reply, status, page(title, '<p>Não foi possível concluir o pedido.</p>'));
  });
}
