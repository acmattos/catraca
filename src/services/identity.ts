import { createHash, randomBytes } from 'node:crypto';
import type { Pool } from 'pg';
import { deleteSession, findSessionUser, insertSession } from '../db/sessions.js';
import { withTransaction } from '../db/tx.js';
import { findUserByEmail, insertUser, type User } from '../db/users.js';
import { normalizeEmail } from '../domain/identity/email.js';
import { hashPassword, verifyPassword } from '../domain/identity/password.js';
import { validateSignup } from '../domain/identity/signup.js';
import { newId } from '../domain/ids.js';

export type { Role, User } from '../db/users.js';

export const SESSION_TTL_SECONDS = 7 * 24 * 60 * 60;

export type RegisterResult = { ok: true } | { ok: false; message: string };

/** Accounts created through the product are always participants. */
export async function registerParticipant(
  pool: Pool,
  input: Record<string, unknown>,
): Promise<RegisterResult> {
  const validation = validateSignup(input);
  if (!validation.ok) return validation;

  const { name, email, password } = validation.data;
  const created = await insertUser(pool, {
    id: newId('usr'),
    name,
    email,
    role: 'participant',
    passwordHash: await hashPassword(password),
  });
  return created ? { ok: true } : { ok: false, message: 'E-mail já cadastrado.' };
}

// Verified when the e-mail is unknown, so both failures take about the same time.
let decoyHash: Promise<string> | undefined;

export async function authenticate(
  pool: Pool,
  email: unknown,
  password: unknown,
): Promise<User | null> {
  if (typeof email !== 'string' || typeof password !== 'string') return null;
  const normalized = normalizeEmail(email);
  if (normalized.includes('\0')) return null;

  const found = await findUserByEmail(pool, normalized);
  decoyHash ??= hashPassword(randomBytes(16).toString('hex'));
  const matches = await verifyPassword(password, found?.passwordHash ?? (await decoyHash));
  if (!found || !matches) return null;
  return { id: found.id, name: found.name, email: found.email, role: found.role };
}

/** The database keeps only the SHA-256 of the token that goes to the cookie. */
function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/** Creates a session and ends the one the browser was using, if any. */
export async function startSession(
  pool: Pool,
  userId: string,
  previousToken?: string,
): Promise<string> {
  const token = randomBytes(32).toString('base64url');
  await withTransaction(pool, async (client) => {
    if (previousToken) await deleteSession(client, hashToken(previousToken));
    await insertSession(client, hashToken(token), userId, SESSION_TTL_SECONDS);
  });
  return token;
}

export function sessionUser(pool: Pool, token: string): Promise<User | null> {
  return findSessionUser(pool, hashToken(token));
}

export function endSession(pool: Pool, token: string): Promise<void> {
  return deleteSession(pool, hashToken(token));
}
