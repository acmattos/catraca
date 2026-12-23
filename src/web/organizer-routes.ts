import type { FastifyInstance } from 'fastify';
import { formatDateTime } from '../domain/events/time.js';
import { createEvent, ownedEvents, type EventRecord } from '../services/events.js';
import type { User } from '../services/identity.js';
import { eventForm, type EventFormValues } from './event-form.js';
import { statusLabel } from './event-labels.js';
import { requireRole } from './guards.js';
import { escapeHtml, page, sendHtml } from './layout.js';

function listPage(user: User, events: EventRecord[]): string {
  const items = events
    .map(
      (event) => `<li><a href="/organizer/events/${event.id}">${escapeHtml(event.name)}</a>
— ${formatDateTime(event.startsAt)} — ${statusLabel(event.status)}</li>`,
    )
    .join('\n');
  const list = events.length ? `<ul>\n${items}\n</ul>` : '<p>Você ainda não criou eventos.</p>';
  const body = `<p>Você entrou como ${escapeHtml(user.name)}.</p>
<p><a href="/organizer/events/new">Novo evento</a></p>
<h2>Meus eventos</h2>
${list}`;
  return page('Área do organizador', body, user);
}

function newEventPage(user: User, values?: EventFormValues, message?: string): string {
  const form = eventForm({
    action: '/organizer/events',
    submit: 'Criar rascunho',
    values,
    message,
  });
  return page('Novo evento', form, user);
}

export function registerOrganizerRoutes(app: FastifyInstance): void {
  const options = { preHandler: requireRole('organizer') };

  app.get('/organizer', options, async (request, reply) => {
    const user = request.user!;
    return sendHtml(reply, 200, listPage(user, await ownedEvents(app.pool, user.id)));
  });

  app.get('/organizer/events/new', options, async (request, reply) =>
    sendHtml(reply, 200, newEventPage(request.user!)),
  );

  app.post('/organizer/events', options, async (request, reply) => {
    const user = request.user!;
    const values = (request.body ?? {}) as Record<string, unknown>;
    // The owner comes from the session; a submitted owner has no effect.
    const result = await createEvent(app.pool, user.id, values);
    if (!result.ok) return sendHtml(reply, 422, newEventPage(user, values, result.message));
    return reply.redirect(`/organizer/events/${result.id}`, 303);
  });
}
