import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { buildApp } from '../../src/app.js';
import { createPool } from '../../src/db/pool.js';
import { newTicketCode } from '../../src/domain/tickets/code.js';
import { createDraft, eventFields, eventRow, seededAccounts, sessions } from './events-helpers.js';
import { testDatabaseUrl } from './helpers.js';
import { postForm } from './identity-helpers.js';
import { insertPendingRow, publishedEventOf, userId } from './tickets-helpers.js';

describe('cancellation on the management page', () => {
  const pool = createPool(testDatabaseUrl());
  const app = buildApp({ pool });
  let who: Awaited<ReturnType<typeof sessions>>;
  let organizer: string;
  let participant: string;

  beforeAll(async () => {
    await seededAccounts(pool);
    who = await sessions(app);
    organizer = await userId(pool, 'organizer.a');
    participant = await userId(pool, 'participant');
  });
  afterAll(async () => {
    await app.close();
    await pool.end();
  });

  const newEvent = () => publishedEventOf(pool, organizer, { name: 'Segredo', capacity: '5' });
  const manage = (eventId: string, session = who.a) =>
    app.inject({ url: `/organizer/events/${eventId}`, cookies: { catraca_session: session } });
  const cancel = (eventId: string, session?: string) =>
    postForm(app, `/organizer/events/${eventId}/cancel`, {}, session);
  const results = (body: string) =>
    [...body.matchAll(/<p data-testid="checkin-result">([^<]*)<\/p>/g)].map((match) => match[1]);

  async function sellOn(eventId: string): Promise<string> {
    const code = newTicketCode();
    await insertPendingRow(pool, eventId, participant, code);
    return code;
  }

  test('F07-C01 the owner cancels a published event once', async () => {
    const eventId = await newEvent();
    const before = await manage(eventId);
    expect(before.body).toContain('data-testid="cancel-form"');
    expect(before.body).toContain(`action="/organizer/events/${eventId}/cancel"`);

    const response = await cancel(eventId, who.a);

    expect(response.statusCode).toBe(303);
    expect(response.headers.location).toBe(`/organizer/events/${eventId}`);
    expect((await eventRow(pool, eventId)).status).toBe('cancelled');
    expect((await cancel(eventId, who.a)).statusCode).toBe(409);
  });

  test('F07-C01 a draft has no cancel form and cannot be cancelled', async () => {
    const draft = await createDraft(app, who.a);
    expect((await manage(draft)).body).not.toContain('cancel-form');
    expect((await cancel(draft, who.a)).statusCode).toBe(409);
    expect((await eventRow(pool, draft)).status).toBe('draft');
  });

  const outsiders = [
    ['organizer B', () => who.b, 404],
    ['participant', () => who.participant, 403],
    ['visitor', () => undefined, 303],
  ] as const;

  test.each(outsiders)('F07-C01 %s cannot cancel', async (_name, session, status) => {
    const eventId = await newEvent();
    await sellOn(eventId);

    const response = await cancel(eventId, session());

    expect(response.statusCode).toBe(status);
    if (status === 303) expect(response.headers.location).toBe('/login');
    expect(response.body).not.toContain('Segredo');
    expect((await eventRow(pool, eventId)).status).toBe('published');
    const { rows } = await pool.query('SELECT status FROM tickets WHERE event_id = $1', [eventId]);
    expect(rows).toEqual([{ status: 'pending' }]);
  });

  test('F07-C03 a cancelled event shows its panel and no form at all', async () => {
    const eventId = await newEvent();
    await cancel(eventId, who.a);

    const { statusCode, body } = await manage(eventId);

    expect(statusCode).toBe(200);
    expect(body).toContain('<h1>Segredo</h1>');
    expect(body).toContain('<dd data-field="status">Cancelado</dd>');
    expect(body).toContain('data-testid="dashboard"');
    expect(results(body)).toEqual(['Evento cancelado']);
    expect(body).not.toMatch(/edit-form|publish-form|cancel-form|checkin-form/);
  });

  test('F07-C03 editing and publishing a cancelled event change nothing', async () => {
    const eventId = await newEvent();
    await cancel(eventId, who.a);
    const before = await eventRow(pool, eventId);
    const url = `/organizer/events/${eventId}`;

    for (const fields of [
      { ...eventFields, name: 'changed', capacity: '9' },
      { ...eventFields, capacity: '0' },
    ]) {
      const edit = await postForm(app, url, fields, who.a);
      expect(edit.statusCode).toBe(409);
      expect(edit.body).toContain('Evento cancelado');
    }
    expect((await postForm(app, `${url}/publish`, {}, who.a)).statusCode).toBe(409);
    expect(await eventRow(pool, eventId)).toEqual(before);
  });

  test('F07-C06 a direct check-in on a cancelled event gets exactly one result', async () => {
    const eventId = await newEvent();
    const own = await sellOn(eventId);
    const other = await sellOn(await newEvent());
    await cancel(eventId, who.a);
    const attempt = async (code: string) =>
      results(
        (await postForm(app, `/organizer/events/${eventId}/check-in`, { code }, who.a)).body,
      );

    expect(await attempt(own)).toEqual(['Evento cancelado']);
    expect(await attempt(other)).toEqual(['Ingresso inválido para este evento']);
    expect(await attempt('ZZZZZZZZ')).toEqual(['Ingresso inválido para este evento']);
  });
});
