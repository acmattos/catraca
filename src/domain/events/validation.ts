import { parseLocalDateTime } from './time.js';

/** Limit of a PostgreSQL `integer`; the product sets no other maximum. */
const MAX_INTEGER = 2_147_483_647;

export interface EventData {
  name: string;
  startsAt: Date;
  location: string;
  capacity: number;
  priceCents: number;
}

export type EventValidation = { ok: true; data: EventData } | { ok: false; message: string };

function text(value: unknown): string {
  // PostgreSQL text cannot hold NUL.
  return typeof value === 'string' && !value.includes('\0') ? value.trim() : '';
}

function parseCapacity(value: unknown): number | null {
  if (typeof value !== 'string' || !/^[0-9]+$/.test(value)) return null;
  const capacity = Number(value);
  return capacity >= 1 && capacity <= MAX_INTEGER ? capacity : null;
}

/** Reais to cents by text manipulation, never through floating point. */
export function parsePriceCents(value: unknown): number | null {
  if (typeof value !== 'string') return null;
  const match = /^([0-9]+)(?:[.,]([0-9]{1,2}))?$/.exec(value);
  if (!match) return null;
  const cents = BigInt(match[1]!) * 100n + BigInt((match[2] ?? '').padEnd(2, '0'));
  return cents > 0n && cents <= BigInt(MAX_INTEGER) ? Number(cents) : null;
}

/** The same rules apply to creation and editing; `now` is the instant of the request. */
export function validateEvent(input: Record<string, unknown>, now: Date): EventValidation {
  const fail = (message: string): EventValidation => ({ ok: false, message });

  const name = text(input.name);
  if (!name) return fail('Informe o nome do evento.');
  const location = text(input.location);
  if (!location) return fail('Informe o local do evento.');

  const startsAt = typeof input.startsAt === 'string' ? parseLocalDateTime(input.startsAt) : null;
  if (!startsAt) return fail('Informe a data e a hora de início.');
  if (startsAt.getTime() <= now.getTime()) return fail('O início precisa estar no futuro.');

  const capacity = parseCapacity(input.capacity);
  if (capacity === null) return fail('A lotação precisa ser um número inteiro a partir de 1.');
  const priceCents = parsePriceCents(input.price);
  if (priceCents === null) return fail('Informe um preço em reais maior que zero.');

  return { ok: true, data: { name, startsAt, location, capacity, priceCents } };
}
