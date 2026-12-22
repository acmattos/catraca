import { isValidEmail, normalizeEmail } from './email.js';

export interface SignupData {
  name: string;
  email: string;
  password: string;
}

export type SignupValidation =
  | { ok: true; data: SignupData }
  | { ok: false; message: string };

const MISSING = 'Preencha nome, e-mail e senha.';

/** Accepts anything a request body may carry; only non-empty strings pass. */
export function validateSignup(input: Record<string, unknown>): SignupValidation {
  const { name, email, password } = input;
  if (typeof name !== 'string' || typeof email !== 'string' || typeof password !== 'string') {
    return { ok: false, message: MISSING };
  }
  const data = { name: name.trim(), email: normalizeEmail(email), password };
  // PostgreSQL text cannot hold NUL.
  if (!data.name || data.name.includes('\0') || !data.email || !password) {
    return { ok: false, message: MISSING };
  }
  if (!isValidEmail(data.email)) return { ok: false, message: 'Informe um e-mail válido.' };
  return { ok: true, data };
}
