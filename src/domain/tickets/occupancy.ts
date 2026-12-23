/** `occupied` is pending plus confirmed tickets. A cancelled event sells nothing. */
export function availableSeats(
  event: { capacity: number; status: string },
  occupied: number,
): number {
  return event.status === 'cancelled' ? 0 : Math.max(0, event.capacity - occupied);
}
