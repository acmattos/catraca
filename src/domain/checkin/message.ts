export type CheckInMessage =
  | 'Ingresso inválido para este evento'
  | 'Evento cancelado'
  | 'Ingresso não confirmado'
  | 'Ingresso já utilizado'
  | 'Entrada liberada';

export interface CheckInEvent {
  status: 'draft' | 'published' | 'cancelled';
}

export interface CheckInTicket {
  status: 'pending' | 'confirmed' | 'declined' | 'cancelled' | 'refunded';
  checkedIn: boolean;
}

/** `ticket` is null when the code matches no ticket of this event. The first true rule wins. */
export function resolveCheckInMessage(
  event: CheckInEvent,
  ticket: CheckInTicket | null,
): CheckInMessage {
  if (!ticket) return 'Ingresso inválido para este evento';
  if (event.status === 'cancelled') return 'Evento cancelado';
  if (ticket.status !== 'confirmed') return 'Ingresso não confirmado';
  if (ticket.checkedIn) return 'Ingresso já utilizado';
  return 'Entrada liberada';
}
