import type { ManagementSection } from '../../web/management/sections.js';

export const checkinSection: ManagementSection = async ({ event }) =>
  event.status === 'published'
    ? `<h2>Check-in</h2>
<form method="post" action="/organizer/events/${event.id}/check-in" data-testid="checkin-form">
<label>Código do ingresso <input name="code" required autocomplete="off"></label>
<button type="submit">Fazer check-in</button>
</form>`
    : '';
