import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { buildApp } from '../../src/app.js';
import { createPool } from '../../src/db/pool.js';
import { publishEvent } from '../../src/services/events.js';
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

const INVALID: Array<[string, Partial<typeof eventFields>]> = [
  ['empty name', { name: '' }],
  ['empty start', { startsAt: '' }],
  ['empty location', { location: '' }],
  ['empty capacity', { capacity: '' }],
  ['capacity 0', { capacity: '0' }],
  ['capacity 1.5', { capacity: '1.5' }],
  ['capacity -1', { capacity: '-1' }],
  ['capacity abc', { capacity: 'abc' }],
  ['capacity above integer', { capacity: '2147483648' }],
  ['empty price', { price: '' }],
  ['price 0', { price: '0' }],
  ['price -1', { price: '-1' }],
  ['price abc', { price: 'abc' }],
  ['price above integer', { price: '21474836,48' }],
  ['past start', { startsAt: '2020-01-01T20:00' }],
];

describe('events', () => {
  const pool = createPool(testDatabaseUrl());
  const app = buildApp({ pool });
  let who: Awaited<ReturnType<typeof sessions>>;
  const get = (url: string, session?: string) =>
    app.inject({ url, cookies: session ? { catraca_session: session } : {} });

  beforeAll(async () => {
    await seededAccounts(pool);
    who = await sessions(app);
  });
  afterAll(async () => {
    await app.close();
    await pool.end();
  });

  test('F02-C01 creates a draft owned by the organizer and lists it', async () => {
    const id = await createDraft(app, who.a, { name: 'Criado' });
    expect(await eventRow(pool, id)).toMatchObject({
      name: 'Criado',
      starts_at: new Date('2030-12-01T23:00:00Z'),
      location: 'Porão',
      capacity: 2,
      price_cents: 10000,
      status: 'draft',
    });
    const list = await get('/organizer', who.a);
    expect(list.statusCode).toBe(200);
    expect(list.body).toContain(`href="/organizer/events/${id}">Criado</a>`);
    expect(list.body).toContain('Rascunho');
  });

  test('F02-C01 ignores a submitted owner or status', async () => {
    const id = await createDraft(app, who.a, {
      owner_id: 'usr_x',
      status: 'published',
    } as Partial<typeof eventFields>);
    const row = await eventRow(pool, id);
    expect(row.status).toBe('draft');
    expect(row.owner_id).not.toBe('usr_x');
  });

  test.each(INVALID)('F02-C02 rejects %s with 422 and creates nothing', async (_case, override) => {
    const before = await eventCount(pool);
    const response = await postForm(
      app,
      '/organizer/events',
      { ...eventFields, ...override },
      who.a,
    );
    expect(response.statusCode).toBe(422);
    expect(response.body).toContain('role="alert"');
    expect(await eventCount(pool)).toBe(before);
  });

  test('F02-C03 a valid edit persists, in draft and after publication', async () => {
    const id = await createDraft(app, who.a);
    const changes = {
      name: 'Novo nome',
      startsAt: '2030-12-02T21:00',
      location: 'Sala',
      capacity: '3',
      price: '1234,50',
    };
    const response = await postForm(app, `/organizer/events/${id}`, changes, who.a);
    expect(response.statusCode).toBe(303);
    expect(response.headers.location).toBe(`/organizer/events/${id}`);
    expect(await eventRow(pool, id)).toMatchObject({
      name: 'Novo nome',
      starts_at: new Date('2030-12-03T00:00:00Z'),
      location: 'Sala',
      capacity: 3,
      price_cents: 123450,
      status: 'draft',
    });

    // The form offers back a price that the validation accepts.
    const page = await get(`/organizer/events/${id}`, who.a);
    expect(page.body).toContain('name="price" inputmode="decimal" value="1234,50"');
    expect(page.body).toContain('value="2030-12-02T21:00"');

    await publishEvent(pool, id, (await eventRow(pool, id)).owner_id);
    await postForm(app, `/organizer/events/${id}`, { ...changes, location: 'Praça' }, who.a);
    expect(await eventRow(pool, id)).toMatchObject({ location: 'Praça', status: 'published' });
  });

  test.each(INVALID)('F02-C03 rejects an edit with %s and keeps the event', async (_c, override) => {
    const id = await createDraft(app, who.a);
    const before = await eventRow(pool, id);
    const response = await postForm(
      app,
      `/organizer/events/${id}`,
      { ...eventFields, name: 'Changed', ...override },
      who.a,
    );
    expect(response.statusCode).toBe(422);
    expect(response.body).toContain('role="alert"');
    expect(response.body).toContain('data-testid="edit-form"');
    expect(await eventRow(pool, id)).toEqual(before);
  });

  test('F02-C04 publishes from the management page, once', async () => {
    const id = await createDraft(app, who.a);
    const url = `/organizer/events/${id}`;
    const draft = await get(url, who.a);
    expect(draft.statusCode).toBe(200);
    expect(draft.body).toContain('data-testid="publish-form"');

    const response = await postForm(app, `${url}/publish`, {}, who.a);
    expect(response.statusCode).toBe(303);
    expect(response.headers.location).toBe(url);
    expect((await eventRow(pool, id)).status).toBe('published');
    expect((await get(url, who.a)).body).not.toContain('data-testid="publish-form"');
    expect((await postForm(app, `${url}/publish`, {}, who.a)).statusCode).toBe(409);
  });

  test('F02-C04 concurrent publications succeed exactly once', async () => {
    const id = await createDraft(app, who.a);
    const owner = (await eventRow(pool, id)).owner_id;
    const results = await Promise.all([1, 2, 3, 4, 5].map(() => publishEvent(pool, id, owner)));
    expect(results.sort()).toEqual(['not_draft', 'not_draft', 'not_draft', 'not_draft', 'published']);
  });

  test('F02-C05 the storefront shows published events only, without login', async () => {
    const published = await createDraft(app, who.a, { name: 'Publicado <b>&' });
    await postForm(app, `/organizer/events/${published}/publish`, {}, who.a);
    const draft = await createDraft(app, who.a, { name: 'Escondido' });

    const home = await get('/');
    expect(home.statusCode).toBe(200);
    expect(home.body).toContain(`<article data-event-id="${published}">`);
    expect(home.body).toContain(`href="/events/${published}">Publicado &lt;b&gt;&amp;</a>`);
    expect(home.body).toContain('01/12/2030 às 20:00');
    expect(home.body).toContain('R$ 100,00');
    expect(home.body).not.toContain(draft);
    expect(home.body).not.toContain('Escondido');

    expect((await get(`/events/${published}`)).statusCode).toBe(200);
    for (const id of [draft, 'evt_unknown', '%00']) {
      const response = await get(`/events/${id}`);
      expect(response.statusCode).toBe(404);
      expect(response.body).not.toContain('Escondido');
    }
  });
});
