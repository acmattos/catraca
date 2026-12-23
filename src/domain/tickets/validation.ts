/** Exactly 16 ASCII digits, as typed: no spaces or separators. */
export function isCardNumber(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9]{16}$/.test(value);
}
