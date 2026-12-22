const MAX_LENGTH = 254;
// Deliberately simple: one `@`, no spaces or control characters, and a domain of
// two or more non-empty segments separated by dots.
const PATTERN = /^[^\s@\p{Cc}]+@[^\s@.\p{Cc}]+(\.[^\s@.\p{Cc}]+)+$/u;

/** Stored and compared without surrounding spaces and in lower case. */
export function normalizeEmail(value: string): string {
  return value.trim().toLowerCase();
}

/** Expects a normalized address. */
export function isValidEmail(email: string): boolean {
  return email.length <= MAX_LENGTH && PATTERN.test(email);
}
