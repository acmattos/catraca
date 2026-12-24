import type { ManagementSection } from '../../web/management/sections.js';

export const cancellationSection: ManagementSection = async ({ event }) =>
  event.status === 'published'
    ? `<h2>Cancelamento</h2>
<p>O cancelamento não pode ser desfeito.</p>
<form method="post" action="/organizer/events/${event.id}/cancel" data-testid="cancel-form">
<button type="submit">Cancelar evento</button>
</form>`
    : '';
