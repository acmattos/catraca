import { createHash, timingSafeEqual } from 'node:crypto';
import type { onRequestAsyncHookHandler } from 'fastify';
import { sendError } from './errors.js';

const digest = (value: Buffer) => createHash('sha256').update(value).digest();

/**
 * `onRequest` hook: it answers before the body is read. Only the key grants access; a
 * session cookie does not. Neither key is ever logged.
 */
export function requireApiKey(apiKey: string): onRequestAsyncHookHandler {
  const expected = digest(Buffer.from(apiKey, 'utf8'));
  return async (request, reply) => {
    const received = request.headers['x-api-key'];
    // Digests have one size, so keys of any length take the same path. Node reads header
    // bytes as latin1, which gives the bytes the client sent back.
    if (
      typeof received !== 'string' ||
      received === '' ||
      !timingSafeEqual(digest(Buffer.from(received, 'latin1')), expected)
    ) {
      return sendError(reply, 'unauthorized');
    }
  };
}
