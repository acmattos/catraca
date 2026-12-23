import { Writable } from 'node:stream';
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest';
import { buildApp } from '../../src/app.js';
import { createPool } from '../../src/db/pool.js';
import { findTicketByCode, findTicketById, listByParticipant } from '../../src/db/tickets.js';
import { purchaseTicket } from '../../src/services/purchase.js';
import { createDraft, seededAccounts, sessions } from './events-helpers.js';
import { testDatabaseUrl } from './helpers.js';
import { loginSession, postForm } from './identity-helpers.js';
import { card, publishedEventOf, ticketRows, userId } from './tickets-helpers.js';

// Lets one test force a code collision; every other call draws a real code.
const forcedCodes: string[] = [];
vi.mock('../../src/domain/tickets/code.js', async (original) => {
  const actual = await original<typeof import('../../src/domain/tickets/code.js')>();
  return { newTicketCode: () => forcedCodes.shift() ?? actual.newTicketCode() };
});

describe('web purchase', () => {
  const pool = createPool(testDatabaseUrl());
  let log = '';
  const stream = new Writable({
    write(chunk, _encoding, done) {
      log += String(chunk);
      done();
    },
  });
  const app = buildApp({ pool, logger: { level: 'trace', stream } });
  let who: Awaited<ReturnType<typeof sessions>>;
  let organizer: string;
  let participant: string;

  const get = (url: string, session?: string) =>
    app.inject({ url, cookies: session ? { catraca_session: session } : {} });
  const buy = (eventId: string, ending: string, session = who.participant) =>
    postForm(app, `/events/${eventId}/purchases`, { cardNumber: card(ending) }, session);
  const newEvent = (fields: { name?: string; capacity?: string; price?: string } = {}) =>
    publishedEventOf(pool, organizer, fields);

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

  test('F03-C01 a visitor is sent to log in and an organizer is refused', async () => {
    const id = await newEvent();
    const visitor = await postForm(app, `/events/${id}/purchases`, { cardNumber: card('0001') });
    expect([visitor.statusCode, visitor.headers.location]).toEqual([303, '/login']);
    expect((await buy(id, '0001', who.a)).statusCode).toBe(403);
    expect(await ticketRows(pool, id)).toEqual([]);

    expect((await get('/my-tickets')).headers.location).toBe('/login');
    expect((await get('/my-tickets', who.a)).statusCode).toBe(403);
    expect((await get(`/events/${id}`)).body).toContain('<a href="/login">Entre para comprar</a>');
    expect((await get(`/events/${id}`, who.participant)).body).toContain('name="cardNumber"');
    expect((await get(`/events/${id}`, who.a)).body).not.toContain('name="cardNumber"');
  });

  test('F03-C02 a card without 16 digits is rejected before anything is persisted', async () => {
    const id = await newEvent({ capacity: '1' });
    const invalid = ['', '123', '400000000000001', '40000000000000011', '40000000000000a1'];
    for (const cardNumber of invalid) {
      const response = await postForm(
        app,
        `/events/${id}/purchases`,
        { cardNumber },
        who.participant,
      );
      expect(response.statusCode).toBe(422);
      expect(response.body).toContain('Número de cartão inválido');
    }
    expect((await postForm(app, `/events/${id}/purchases`, {}, who.participant)).statusCode).toBe(
      422,
    );
    expect(await ticketRows(pool, id)).toEqual([]);
    expect((await get(`/events/${id}`)).body).not.toContain('Ingressos esgotados');
    const buyer = { channel: 'web', participantId: participant } as const;
    expect(() => purchaseTicket(pool, { eventId: id, buyer, cardNumber: '123' })).toThrow(
      /^purchaseTicket: invalid card number$/,
    );
  });

  test('F03-C03 the purchase answers at once with a pending ticket that holds the seat', async () => {
    const id = await newEvent({ capacity: '1' });
    const started = Date.now();
    const response = await buy(id, '0003');
    expect(Date.now() - started).toBeLessThan(5_000);
    expect([response.statusCode, response.headers.location]).toEqual([303, '/my-tickets']);

    const [ticket, ...others] = await ticketRows(pool, id);
    expect(others).toEqual([]);
    expect(ticket).toMatchObject({
      status: 'pending',
      channel: 'web',
      participant_id: participant,
      buyer_email: null,
      price_cents: 10000,
      checked_in_at: null,
      processed: false,
    });
    expect((await get(`/events/${id}`, who.participant)).body).toContain('Ingressos esgotados');

    const stored = await findTicketById(pool, ticket!.id);
    expect(stored).toMatchObject({ eventId: id, code: ticket!.code, checkedIn: false });
    expect(await findTicketByCode(pool, ticket!.code)).toEqual(stored);
    expect(await findTicketById(pool, 'tkt_unknown')).toBeNull();
    expect(await findTicketByCode(pool, '\0')).toBeNull();
  });

  test('F03-C04 a draft or unknown event cannot be bought', async () => {
    const draft = await createDraft(app, who.a);
    for (const id of [draft, 'evt_unknown', '%00']) {
      expect((await buy(id, '0001')).statusCode).toBe(404);
    }
    expect(await ticketRows(pool, draft)).toEqual([]);
  });

  test('F03-C09 without seats the storefront says so, instead of the purchase or in answer', async () => {
    const id = await newEvent({ name: 'Lotado', capacity: '1' });
    expect((await buy(id, '0001')).statusCode).toBe(303);

    for (const session of [undefined, who.participant]) {
      const page = await get(`/events/${id}`, session);
      expect(page.statusCode).toBe(200);
      expect(page.body).toContain('Ingressos esgotados');
      expect(page.body).not.toContain('name="cardNumber"');
    }
    const home = (await get('/')).body;
    const article = home.slice(home.indexOf(`data-event-id="${id}"`));
    expect(article.slice(0, article.indexOf('</article>'))).toContain('Ingressos esgotados');

    const refused = await buy(id, '0001');
    expect(refused.statusCode).toBe(409);
    expect(refused.body).toContain('Ingressos esgotados');
    expect(await ticketRows(pool, id)).toHaveLength(1);
  });

  test('F03-C12 a new price only applies to later purchases', async () => {
    const id = await newEvent({ capacity: '3' });
    await buy(id, '0001');
    const edit = { name: 'E1', startsAt: '2030-12-01T20:00', location: 'Porão' };
    await postForm(
      app,
      `/organizer/events/${id}`,
      { ...edit, capacity: '3', price: '150,00' },
      who.a,
    );
    await buy(id, '0001');
    expect((await ticketRows(pool, id)).map((row) => row.price_cents)).toEqual([10000, 15000]);
  });

  test('F03-C08 my tickets lists event, label and code, newest first', async () => {
    await pool.query('TRUNCATE payment_jobs, tickets');
    const first = await newEvent({ name: 'Primeiro <b>' });
    const second = await newEvent({ name: 'Segundo' });
    await buy(first, '0001');
    await buy(second, '0002');
    await pool.query(`UPDATE tickets SET status = 'declined' WHERE event_id = $1`, [second]);
    const [older] = await ticketRows(pool, first);
    const [newer] = await ticketRows(pool, second);

    const page = await get('/my-tickets', who.participant);
    expect(page.statusCode).toBe(200);
    const tags = page.body.match(/<tr data-testid="ticket"[^>]*>/g);
    expect(tags).toEqual([
      `<tr data-testid="ticket" data-event-id="${second}" data-code="${newer!.code}" data-status="declined">`,
      `<tr data-testid="ticket" data-event-id="${first}" data-code="${older!.code}" data-status="pending">`,
    ]);
    for (const text of ['Primeiro &lt;b&gt;', 'Segundo', 'pendente', 'recusado']) {
      expect(page.body).toContain(`<td>${text}</td>`);
    }
    expect(page.body).toContain(`<td>${older!.code}</td>`);
    expect(await listByParticipant(pool, participant)).toHaveLength(2);
  });

  test('F03-C08 a code collision draws another code', async () => {
    const id = await newEvent({ capacity: '3' });
    forcedCodes.push('AAAAAAAA', 'AAAAAAAA', 'BBBBBBBB');
    await buy(id, '0001');
    await buy(id, '0001');
    expect((await ticketRows(pool, id)).map((row) => row.code)).toEqual(['AAAAAAAA', 'BBBBBBBB']);
  });

  test('X02 F03-C08 a new account sees its own ticket and nobody else does', async () => {
    const id = await newEvent({ name: 'So meu' });
    const signup = async (name: string) => {
      const fields = { name, email: `${name}@example.com`, password: 'password-123' };
      expect((await postForm(app, '/signup', fields)).statusCode).toBe(303);
      return (await loginSession(app, fields.email, fields.password))!;
    };
    const mine = await signup('dono');
    const other = await signup('outro');
    expect((await buy(id, '0001', mine)).statusCode).toBe(303);
    const [ticket] = await ticketRows(pool, id);

    expect((await get('/my-tickets', mine)).body).toContain(ticket!.code);
    const response = await get(`/my-tickets?participantId=${ticket!.participant_id}`, other);
    expect(response.statusCode).toBe(200);
    expect(response.body).not.toContain(ticket!.code);
    expect(response.body).not.toContain('So meu');
  });

  test('F03-C02 F03-C03 no card number reaches the database or the log', async () => {
    const id = await newEvent({ capacity: '1' });
    log = '';
    const numbers = ['4929123412340001', '4929123412340002', '49291234123400019'];
    for (const cardNumber of numbers) {
      await postForm(app, `/events/${id}/purchases`, { cardNumber }, who.participant);
    }
    expect(log).toContain(`/events/${id}/purchases`);
    const { rows } = await pool.query(
      `SELECT row_to_json(t)::text AS row FROM tickets t
       UNION ALL SELECT row_to_json(j)::text FROM payment_jobs j`,
    );
    const stored = rows.map((row) => row.row).join('\n');
    for (const secret of ['492912341234', ...numbers]) {
      expect(log).not.toContain(secret);
      expect(stored).not.toContain(secret);
    }
  });
});
