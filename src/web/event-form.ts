import { toLocalDateTime } from '../domain/events/time.js';
import { centsToInput } from '../domain/money.js';
import type { EventRecord } from '../services/events.js';
import { escapeHtml } from './layout.js';

/** What the fields show: the stored event, or what was submitted and rejected. */
export type EventFormValues = Record<string, unknown>;

export function eventFormValues(event: EventRecord): EventFormValues {
  return {
    name: event.name,
    startsAt: toLocalDateTime(event.startsAt),
    location: event.location,
    capacity: String(event.capacity),
    price: centsToInput(event.priceCents),
  };
}

export function eventForm(options: {
  action: string;
  submit: string;
  values?: EventFormValues;
  message?: string;
  testId?: string;
}): string {
  const { action, submit, values = {}, message, testId } = options;
  const value = (key: string) => {
    const raw = values[key];
    return typeof raw === 'string' ? escapeHtml(raw) : '';
  };
  const alert = message ? `<p role="alert">${escapeHtml(message)}</p>` : '';
  const id = testId ? ` data-testid="${testId}"` : '';
  // `novalidate`: the server is the one that validates and answers with the message.
  return `${alert}
<form method="post" action="${escapeHtml(action)}"${id} novalidate>
<p><label>Nome <input name="name" value="${value('name')}"></label></p>
<p><label>Início <input type="datetime-local" name="startsAt" value="${value('startsAt')}"></label></p>
<p><label>Local <input name="location" value="${value('location')}"></label></p>
<p><label>Lotação <input name="capacity" inputmode="numeric" value="${value('capacity')}"></label></p>
<p><label>Preço (R$) <input name="price" inputmode="decimal" value="${value('price')}"></label></p>
<button type="submit">${escapeHtml(submit)}</button>
</form>`;
}
