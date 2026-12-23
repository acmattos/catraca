import type { FastifyError, FastifyReply, FastifyRequest } from 'fastify';

export type PartnerError =
  | 'unauthorized'
  | 'invalid_request'
  | 'event_not_available'
  | 'sold_out'
  | 'internal_error';

const STATUS: Record<PartnerError, number> = {
  unauthorized: 401,
  invalid_request: 422,
  event_not_available: 404,
  sold_out: 409,
  internal_error: 500,
};

/** Raised by Fastify while reading the body: malformed, too large or not JSON. */
const BODY_READ_STATUS = new Set([400, 413, 415]);

export function sendError(reply: FastifyReply, error: PartnerError) {
  return reply.code(STATUS[error]).send({ error });
}

export function handlePartnerError(
  error: FastifyError,
  request: FastifyRequest,
  reply: FastifyReply,
) {
  if (BODY_READ_STATUS.has(error.statusCode ?? 0)) return sendError(reply, 'invalid_request');
  request.log.error({ err: error }, 'partner request failed');
  return sendError(reply, 'internal_error');
}
