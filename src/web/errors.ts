import type { FastifyError, FastifyInstance } from 'fastify';
import { page, sendHtml } from './layout.js';

/** Unexpected failures get a generic page; details go only to the log. */
export function registerErrorPage(app: FastifyInstance): void {
  app.setErrorHandler<FastifyError>((error, request, reply) => {
    const status = error.statusCode && error.statusCode < 500 ? error.statusCode : 500;
    if (status === 500) request.log.error({ err: error }, 'request failed');
    const title = status === 500 ? 'Erro inesperado' : 'Requisição inválida';
    return sendHtml(reply, status, page(title, '<p>Não foi possível concluir o pedido.</p>'));
  });
}
