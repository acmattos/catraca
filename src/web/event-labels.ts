import type { EventStatus } from '../services/events.js';

const LABELS: Record<EventStatus, string> = {
  draft: 'Rascunho',
  published: 'Publicado',
  cancelled: 'Cancelado',
};

export function statusLabel(status: EventStatus): string {
  return LABELS[status];
}
