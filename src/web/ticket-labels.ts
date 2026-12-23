import type { TicketStatus } from '../db/tickets.js';

const LABELS: Record<TicketStatus, string> = {
  pending: 'pendente',
  confirmed: 'confirmado',
  declined: 'recusado',
  cancelled: 'cancelado',
  refunded: 'estornado',
};

export function ticketStatusLabel(status: TicketStatus): string {
  return LABELS[status];
}
