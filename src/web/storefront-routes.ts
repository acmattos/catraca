import type { FastifyInstance } from 'fastify';
import { formatDateTime } from '../domain/events/time.js';
import { formatMoney } from '../domain/money.js';
import { publishedEvent, publishedEvents, type EventRecord } from '../services/events.js';
import { NotFoundError } from './errors.js';
import { escapeHtml, page, sendHtml } from './layout.js';

function details(event: EventRecord): string {
  return `<dl>
<dt>Início</dt><dd>${formatDateTime(event.startsAt)}</dd>
<dt>Local</dt><dd>${escapeHtml(event.location)}</dd>
<dt>Preço</dt><dd>${formatMoney(event.priceCents)}</dd>
</dl>`;
}

export function registerStorefrontRoutes(app: FastifyInstance): void {
  app.get('/', async (request, reply) => {
    const events = await publishedEvents(app.pool);
    const articles = events.map(
      (event) => `<article data-event-id="${event.id}">
<h2><a href="/events/${event.id}">${escapeHtml(event.name)}</a></h2>
${details(event)}
</article>`,
    );
    const body = articles.join('\n') || '<p>Nenhum evento publicado no momento.</p>';
    return sendHtml(reply, 200, page('Eventos', body, request.user));
  });

  app.get('/events/:eventId', async (request, reply) => {
    const { eventId } = request.params as { eventId: string };
    const event = await publishedEvent(app.pool, eventId);
    if (!event) throw new NotFoundError();
    return sendHtml(reply, 200, page(event.name, details(event), request.user));
  });
}
