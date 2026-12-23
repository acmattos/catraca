import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { buildApp } from '../../src/app.js';
import { createPool } from '../../src/db/pool.js';
import { testDatabaseUrl } from './helpers.js';
import {
  createDraft,
  eventCount,
  eventFields,
  eventRow,
  seededAccounts,
  sessions,
} from './events-helpers.js';
import { postForm } from './identity-helpers.js';

// F01 -> F02: the identity and the roles of F01 isolate the management of F02.
describe('management access', () => {
  const pool = createPool(testDatabaseUrl());
  const app = buildApp({ pool });
  let who: Awaited<ReturnType<typeof sessions>>;
  let draft: string;
  const get = (url: string, session?: string) =>
    app.inject({ url, cookies: session ? { catraca_session: session } : {} });
  const SECRETS = /Segredo|Cofre|777|4321,00|4\.321,00/;

  beforeAll(async () => {
    await seededAccounts(pool);
    who = await sessions(app);
    draft = await createDraft(app, who.a, {
      name: 'Segredo',
      location: 'Cofre',
      capacity: '777',
      price: '4321,00',
    });
  });
  afterAll(async () => {
    await app.close();
    await pool.end();
  });

  const outsiders = [
    ['organizer B', () => who.b, 404],
    ['participant', () => who.participant, 403],
    ['visitor', () => undefined, 303],
  ] as const;

  test('X01 F02-C06 organizer A operates the event and owns it', async () => {
    const response = await get(`/organizer/events/${draft}`, who.a);
    expect(response.statusCode).toBe(200);
    expect(response.body).toContain('Segredo');
    const { rows } = await pool.query(
      'SELECT u.email FROM events e JOIN users u ON u.id = e.owner_id WHERE e.id = $1',
      [draft],
    );
    expect(rows).toEqual([{ email: 'organizer.a@catraca.test' }]);
  });

  test.each(outsiders)('X01 F02-C06 %s reads nothing by direct URL', async (_n, session, status) => {
    const response = await get(`/organizer/events/${draft}`, session());
    expect(response.statusCode).toBe(status);
    expect(response.body).not.toMatch(SECRETS);
    if (status === 303) expect(response.headers.location).toBe('/login');
  });

  test('F02-C06 the list of organizer B has nothing of A', async () => {
    const response = await get('/organizer', who.b);
    expect(response.statusCode).toBe(200);
    expect(response.body).not.toContain(draft);
    expect(response.body).not.toMatch(SECRETS);
  });

  test.each(outsiders)(
    'X01 F02-C07 %s cannot edit or publish it',
    async (_name, session, status) => {
      const before = await eventRow(pool, draft);
      const url = `/organizer/events/${draft}`;
      // Valid and invalid input get the same answer: ownership comes first.
      for (const response of [
        await postForm(app, url, { ...eventFields, name: 'hacked' }, session()),
        await postForm(app, url, { ...eventFields, capacity: '0' }, session()),
        await postForm(app, `${url}/publish`, {}, session()),
      ]) {
        expect(response.statusCode).toBe(status);
        expect(response.body).not.toMatch(SECRETS);
      }
      expect(await eventRow(pool, draft)).toEqual(before);
    },
  );

  test('F02-C06 someone else\'s event is indistinguishable from a missing one', async () => {
    const foreign = await get(`/organizer/events/${draft}`, who.b);
    for (const id of ['evt_000000000000', 'nope', '%00']) {
      const missing = await get(`/organizer/events/${id}`, who.b);
      expect(missing.statusCode).toBe(404);
      expect(missing.body).toBe(foreign.body);
    }
  });

  test.each(outsiders)(
    'F02-C07 %s cannot use the creation form for the area of others',
    async (name, session, status) => {
      const expected = name === 'organizer B' ? 200 : status;
      expect((await get('/organizer/events/new', session())).statusCode).toBe(expected);
      if (name === 'organizer B') return;
      const before = await eventCount(pool);
      const response = await postForm(app, '/organizer/events', eventFields, session());
      expect(response.statusCode).toBe(status);
      expect(await eventCount(pool)).toBe(before);
    },
  );
});
