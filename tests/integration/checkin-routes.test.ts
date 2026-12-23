import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { buildApp } from '../../src/app.js';
import { createPool } from '../../src/db/pool.js';
import type { TicketStatus } from '../../src/db/tickets.js';
import { newTicketCode } from '../../src/domain/tickets/code.js';
import { createDraft, seededAccounts, sessions } from './events-helpers.js';
import { testDatabaseUrl } from './helpers.js';
import { postForm } from './identity-helpers.js';
import { insertPendingRow, publishedEventOf, userId } from './tickets-helpers.js';

describe('check-in on the management page', () => {
  const pool = createPool(testDatabaseUrl());
  const app = buildApp({ pool });
  let who: Awaited<ReturnType<typeof sessions>>;
  let organizerA: string;
  let organizerB: string;
  let participant: string;

  beforeAll(async () => {
    await seededAccounts(pool);
    who = await sessions(app);
    organizerA = await userId(pool, 'organizer.a');
    organizerB = await userId(pool, 'organizer.b');
    participant = await userId(pool, 'participant');
  });
  afterAll(async () => {
    await app.close();
    await pool.end();
  });

  const newEvent = (ownerId = organizerA, name = 'Porta') =>
    publishedEventOf(pool, ownerId, { name, capacity: '10' });

  async function newTicket(eventId: string, status: TicketStatus = 'confirmed'): Promise<string> {
    const code = newTicketCode();
    await insertPendingRow(pool, eventId, participant, code);
    await pool.query('UPDATE tickets SET status = $2 WHERE code = $1', [code, status]);
    return code;
  }

  const checkedIn = async (code: string) =>
    (await pool.query('SELECT checked_in_at FROM tickets WHERE code = $1', [code])).rows[0]
      .checked_in_at !== null;

  const post = (eventId: string, fields: Record<string, string>, session?: string) =>
    postForm(app, `/organizer/events/${eventId}/check-in`, fields, session);

  const page = (eventId: string, session = who.a) =>
    app.inject({ url: `/organizer/events/${eventId}`, cookies: { catraca_session: session } });

  /** Every result line of the page: there must be exactly one. */
  const results = (body: string) =>
    [...body.matchAll(/<p data-testid="checkin-result">([^<]*)<\/p>/g)].map((match) => match[1]);

  async function submit(eventId: string, code: string): Promise<string[]> {
    const response = await post(eventId, { code }, who.a);
    expect(response.statusCode).toBe(200);
    return results(response.body) as string[];
  }

  test('F05-C01 the owner has the field and admits a confirmed ticket', async () => {
    const eventId = await newEvent();
    const code = await newTicket(eventId);
    const before = await page(eventId);
    expect(before.body).toContain('data-testid="checkin-form"');
    expect(before.body).toContain(`action="/organizer/events/${eventId}/check-in"`);
    expect(results(before.body)).toEqual([]);

    const response = await post(eventId, { code: `  ${code.toLowerCase()} ` }, who.a);

    expect(response.statusCode).toBe(200);
    expect(response.headers['content-type']).toContain('text/html');
    expect(results(response.body)).toEqual(['Entrada liberada']);
    expect(response.body).toContain('data-testid="checkin-form"');
    expect(await checkedIn(code)).toBe(true);
  });

  test('F05-C02 a repeated code shows that the ticket was used', async () => {
    const eventId = await newEvent();
    const code = await newTicket(eventId);
    expect(await submit(eventId, code)).toEqual(['Entrada liberada']);
    expect(await submit(eventId, code)).toEqual(['Ingresso já utilizado']);
  });

  test.each(['pending', 'declined', 'cancelled', 'refunded'] as const)(
    'F05-C03 a %s ticket is shown as not confirmed',
    async (status) => {
      const eventId = await newEvent();
      const code = await newTicket(eventId, status);
      expect(await submit(eventId, code)).toEqual(['Ingresso não confirmado']);
      expect(await checkedIn(code)).toBe(false);
    },
  );

  test('F05-C04 missing codes and tickets of other events get the same answer', async () => {
    const eventId = await newEvent();
    const other = await newEvent(organizerA, 'Segredo');
    const foreign = await newTicket(other);

    const missing = await post(eventId, { code: 'ZZZZZZZZ' }, who.a);
    const elsewhere = await post(eventId, { code: foreign }, who.a);

    expect(results(missing.body)).toEqual(['Ingresso inválido para este evento']);
    expect(elsewhere.body).toBe(missing.body);
    expect(elsewhere.body).not.toContain(foreign);
    expect(elsewhere.body).not.toContain('Segredo');
    expect(await checkedIn(foreign)).toBe(false);
  });

  test('F05-C04 an absent or repeated field and markup match no ticket', async () => {
    const eventId = await newEvent();
    const code = await newTicket(eventId);
    const url = `/organizer/events/${eventId}/check-in`;
    const repeated = await app.inject({
      method: 'POST',
      url,
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      cookies: { catraca_session: who.a },
      payload: `code=${code}&code=${code}`,
    });
    const bodiless = await app.inject({ method: 'POST', url, cookies: { catraca_session: who.a } });
    const markup = await post(eventId, { code: '<script>x</script>' }, who.a);

    for (const response of [repeated, bodiless, markup]) {
      expect(response.statusCode).toBe(200);
      expect(results(response.body)).toEqual(['Ingresso inválido para este evento']);
    }
    expect(markup.body).not.toContain('<script>x');
    expect(await checkedIn(code)).toBe(false);
  });

  const outsiders = [
    ['organizer B', () => who.b, 404],
    ['participant', () => who.participant, 403],
    ['visitor', () => undefined, 303],
  ] as const;

  test.each(outsiders)('F05-C06 %s cannot check in', async (_name, session, status) => {
    const eventId = await newEvent(organizerA, 'Segredo');
    const code = await newTicket(eventId);

    const response = await post(eventId, { code }, session());

    expect(response.statusCode).toBe(status);
    if (status === 303) expect(response.headers.location).toBe('/login');
    expect(response.body).not.toContain('checkin-result');
    expect(response.body).not.toContain(code);
    expect(response.body).not.toContain('Segredo');
    expect(await checkedIn(code)).toBe(false);
  });

  test('X06 the management of F02 lets in only the owner, for that event', async () => {
    const eventA = await newEvent(organizerA);
    const eventB = await newEvent(organizerB);
    const code = await newTicket(eventB);

    expect(await submit(eventA, code)).toEqual(['Ingresso inválido para este evento']);
    expect((await post(eventB, { code }, who.a)).statusCode).toBe(404);
    const missing = await post('evt_000000000000', { code }, who.a);
    expect(missing.statusCode).toBe(404);
    expect(await checkedIn(code)).toBe(false);

    const owner = await post(eventB, { code }, who.b);
    expect(results(owner.body)).toEqual(['Entrada liberada']);
  });

  test('F05 a draft has no check-in form', async () => {
    const draft = await createDraft(app, who.a);
    expect((await page(draft)).body).not.toContain('checkin-form');
  });

  test('F05 a cancelled event has no form and admits nobody', async () => {
    const eventId = await newEvent();
    const code = await newTicket(eventId);
    await pool.query(`UPDATE events SET status = 'cancelled' WHERE id = $1`, [eventId]);

    expect((await page(eventId)).body).not.toContain('checkin-form');
    expect(await submit(eventId, code)).toEqual(['Evento cancelado']);
    expect(await checkedIn(code)).toBe(false);
  });
});
