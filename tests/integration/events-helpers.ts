import type { FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import { runSeed } from '../../src/db/seed.js';
import { emptyIdentityTables, loginSession, postForm } from './identity-helpers.js';

export const eventFields = {
  name: 'E1',
  startsAt: '2030-12-01T20:00',
  location: 'Porão',
  capacity: '2',
  price: '100,00',
};

/** Empty events and the three seed accounts. */
export async function seededAccounts(pool: Pool): Promise<void> {
  await emptyIdentityTables(pool);
  await runSeed(pool);
}

export async function sessions(app: FastifyInstance) {
  const login = async (name: string, password: string) =>
    (await loginSession(app, `${name}@catraca.test`, password))!;
  return {
    a: await login('organizer.a', 'organizer-a-password'),
    b: await login('organizer.b', 'organizer-b-password'),
    participant: await login('participant', 'participant-password'),
  };
}

/** Creates a draft and returns its ID. */
export async function createDraft(
  app: FastifyInstance,
  session: string,
  fields: Partial<typeof eventFields> = {},
): Promise<string> {
  const response = await postForm(app, '/organizer/events', { ...eventFields, ...fields }, session);
  const id = /^\/organizer\/events\/(evt_[a-z0-9]{12})$/.exec(String(response.headers.location));
  if (!id) throw new Error(`event not created: ${response.statusCode}`);
  return id[1]!;
}

export async function eventRow(pool: Pool, id: string) {
  const { rows } = await pool.query('SELECT * FROM events WHERE id = $1', [id]);
  return rows[0];
}

export async function eventCount(pool: Pool): Promise<number> {
  const { rows } = await pool.query<{ n: number }>('SELECT count(*)::int AS n FROM events');
  return rows[0]!.n;
}
