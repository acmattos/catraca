import type { FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import { runMigrations } from '../../src/db/migrate.js';

/** Real schema, no accounts. Test files run one at a time. */
export async function emptyIdentityTables(pool: Pool): Promise<void> {
  await runMigrations(pool);
  // CASCADE: later migrations add tables that reference users.
  await pool.query('TRUNCATE users, sessions CASCADE');
}

export async function userCount(pool: Pool): Promise<number> {
  const { rows } = await pool.query<{ n: number }>('SELECT count(*)::int AS n FROM users');
  return rows[0]!.n;
}

/** Sends an HTML form, optionally with the session cookie. */
export function postForm(
  app: FastifyInstance,
  url: string,
  fields: Record<string, string> = {},
  session?: string,
) {
  return app.inject({
    method: 'POST',
    url,
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    cookies: session ? { catraca_session: session } : {},
    payload: new URLSearchParams(fields).toString(),
  });
}

export async function loginSession(app: FastifyInstance, email: string, password: string) {
  const response = await postForm(app, '/login', { email, password });
  return response.cookies.find((cookie) => cookie.name === 'catraca_session')?.value;
}
