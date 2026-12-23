/** The product has a single time zone. */
export const UTC_OFFSET = '-03:00';
const OFFSET_MS = -3 * 60 * 60 * 1000;

/** `AAAA-MM-DDTHH:MM` read in -03:00, or null when it is not a real date and time. */
export function parseLocalDateTime(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return null;
  const date = new Date(`${value}:00${UTC_OFFSET}`);
  // `Date` rolls 30 February over to March: the round trip catches it.
  if (Number.isNaN(date.getTime()) || toLocalDateTime(date) !== value) return null;
  return date;
}

/** The value of a `datetime-local` field, in -03:00. */
export function toLocalDateTime(date: Date): string {
  return new Date(date.getTime() + OFFSET_MS).toISOString().slice(0, 16);
}

/** For display: `dd/mm/aaaa às HH:MM`. */
export function formatDateTime(date: Date): string {
  const [day, time] = toLocalDateTime(date).split('T') as [string, string];
  return `${day.split('-').reverse().join('/')} às ${time}`;
}
