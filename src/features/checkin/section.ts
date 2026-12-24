import type { ManagementSection } from '../../web/management/sections.js';

export const checkinSection: ManagementSection = async ({ event, checkinResult }) => {
  // R10 lets the message take the place of the field. When an attempt was just answered, the page
  // already shows its own result, and there is never a second one.
  if (event.status === 'cancelled') {
    return checkinResult ? '' : '<p data-testid="checkin-result">Evento cancelado</p>';
  }
  return event.status === 'published'
    ? `<h2>Check-in</h2>
<form method="post" action="/organizer/events/${event.id}/check-in" data-testid="checkin-form">
<label>Código do ingresso <input name="code" required autocomplete="off"></label>
<button type="submit">Fazer check-in</button>
</form>`
    : '';
};
