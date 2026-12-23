import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { buildApp } from '../../src/app.js';
import { createPool } from '../../src/db/pool.js';
import { newTicketCode } from '../../src/domain/tickets/code.js';
import { createDraft, seededAccounts, sessions } from './events-helpers.js';
import { testDatabaseUrl } from './helpers.js';
import { insertPendingRow, publishedEventOf, userId } from './tickets-helpers.js';

describe('dashboard on the management page', () => {
  const pool = createPool(testDatabaseUrl());
  const app = buildApp({ pool });
  let who: Awaited<ReturnType<typeof sessions>>;
  let eventId: string;

  beforeAll(async () => {
    await seededAccounts(pool);
    who = await sessions(app);
    const organizer = await userId(pool, 'organizer.a');
    const participant = await userId(pool, 'participant');
    eventId = await publishedEventOf(pool, organizer, { name: 'Segredo', capacity: '7' });
    await insertPendingRow(pool, eventId, participant, newTicketCode());
  });
  afterAll(async () => {
    await app.close();
    await pool.end();
  });

  const get = (url: string, session?: string) =>
    app.inject({ url, cookies: session ? { catraca_session: session } : {} });

  test('X08 the owner sees the six indicators, one per line, in order', async () => {
    const response = await get(`/organizer/events/${eventId}`, who.a);

    expect(response.statusCode).toBe(200);
    expect(response.body).toContain(`<dl data-testid="dashboard">
<dt>Confirmados</dt><dd data-metric="confirmed">0</dd>
<dt>Pendentes</dt><dd data-metric="pending">1</dd>
<dt>Check-ins</dt><dd data-metric="checkins">0</dd>
<dt>Vagas disponíveis</dt><dd data-metric="available">6</dd>
<dt>Receita</dt><dd data-metric="revenue">R$ 0,00</dd>
<dt>Estornados</dt><dd data-metric="refunded">0</dd>
</dl>`);
  });

  test('F06-C01 a draft has the indicators with zeros', async () => {
    const draft = await createDraft(app, who.a, { capacity: '4' });
    const { body } = await get(`/organizer/events/${draft}`, who.a);
    expect(body).toContain('data-metric="available">4<');
    expect(body).toContain('data-metric="revenue">R$ 0,00<');
  });

  const outsiders = [
    ['organizer B', () => who.b, 404],
    ['participant', () => who.participant, 403],
    ['visitor', () => undefined, 303],
  ] as const;

  test.each(outsiders)('X08 F06-C06 %s sees no indicator', async (_name, session, status) => {
    const response = await get(`/organizer/events/${eventId}`, session());

    expect(response.statusCode).toBe(status);
    expect(response.body).not.toMatch(/data-metric|data-testid="dashboard"|Segredo/);
  });
});
