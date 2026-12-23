import type { FastifyInstance } from 'fastify';
import { formatDateTime } from '../domain/events/time.js';
import { formatMoney } from '../domain/money.js';
import { publishedEvent, publishedEvents, type PublicEvent } from '../services/events.js';
import type { User } from '../services/identity.js';
import { NotFoundError } from './errors.js';
import { escapeHtml, page, sendHtml } from './layout.js';

const SOLD_OUT = '<p>Ingressos esgotados</p>';

/** What takes the place of the purchase, according to the seats and to who is looking. */
function purchase(event: PublicEvent, user: User | null): string {
  if (event.availableSeats === 0) return SOLD_OUT;
  if (!user) return '<p><a href="/login">Entre para comprar</a></p>';
  if (user.role !== 'participant') return '';
  return `<form method="post" action="/events/${event.id}/purchases" data-testid="purchase-form" novalidate>
<p><label>Número do cartão <input name="cardNumber" inputmode="numeric" autocomplete="off"></label></p>
<button type="submit">Comprar</button>
</form>`;
}

function details(event: PublicEvent): string {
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
${event.availableSeats === 0 ? SOLD_OUT : ''}
</article>`,
    );
    const body = articles.join('\n') || '<p>Nenhum evento publicado no momento.</p>';
    return sendHtml(reply, 200, page('Eventos', body, request.user));
  });

  app.get('/events/:eventId', async (request, reply) => {
    const { eventId } = request.params as { eventId: string };
    const event = await publishedEvent(app.pool, eventId);
    if (!event) throw new NotFoundError();
    return sendHtml(reply, 200, page(event.name, `${details(event)}\n${purchase(event, request.user)}`, request.user));
  });
}
