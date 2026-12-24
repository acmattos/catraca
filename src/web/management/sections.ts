import type { Pool } from 'pg';
import { cancellationSection } from '../../features/cancellation/section.js';
import { checkinSection } from '../../features/checkin/section.js';
import { dashboardSection } from '../../features/dashboard/section.js';
import type { EventRecord } from '../../services/events.js';
import { eventForm, eventFormValues, type EventFormValues } from '../event-form.js';

export interface ManagementContext {
  event: EventRecord;
  pool: Pool;
  /** Set when an edit was rejected: the form keeps what was typed. */
  edit?: { values: EventFormValues; message: string };
  /** Set when a check-in was just answered: the page shows it above the sections. */
  checkinResult?: string;
}

/** A block of the management page. It returns trusted HTML, or an empty string. */
export type ManagementSection = (ctx: ManagementContext) => Promise<string>;

const editSection: ManagementSection = async ({ event, edit }) =>
  event.status === 'cancelled'
    ? ''
    : `<h2>Editar</h2>
${eventForm({
  action: `/organizer/events/${event.id}`,
  submit: 'Salvar',
  testId: 'edit-form',
  values: edit?.values ?? eventFormValues(event),
  message: edit?.message,
})}`;

const publishSection: ManagementSection = async ({ event }) =>
  event.status === 'draft'
    ? `<form method="post" action="/organizer/events/${event.id}/publish" data-testid="publish-form">
<button type="submit">Publicar</button>
</form>`
    : '';

/** In display order. F05 to F07 only change their own section. */
export const managementSections: readonly ManagementSection[] = [
  editSection,
  publishSection,
  checkinSection,
  dashboardSection,
  cancellationSection,
];
