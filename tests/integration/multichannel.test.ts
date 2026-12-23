import { spawnSync } from 'node:child_process';
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest';
import { buildApp } from '../../src/app.js';
import { loadConfig } from '../../src/config.js';
import { createPool } from '../../src/db/pool.js';
import { findTicketByCode } from '../../src/db/tickets.js';
import { seededAccounts, sessions } from './events-helpers.js';
import { testDatabaseUrl } from './helpers.js';
import { postForm } from './identity-helpers.js';
import {
  card,
  publishedEventOf,
  runWorkerUntil,
  ticketRows,
  userId,
  waitForLockWaiters,
} from './tickets-helpers.js';

describe('web storefront and partner API together', () => {
  const pool = createPool(testDatabaseUrl());
  const app = buildApp({ pool });
  const headers = { 'x-api-key': loadConfig(process.env).partnerApiKey };
  let participant: string;
  let organizer: string;

  const webBuy = (eventId: string) =>
    postForm(app, `/events/${eventId}/purchases`, { cardNumber: card('0001') }, participant);
  const apiBuy = (eventId: string) =>
    app.inject({
      method: 'POST',
      url: `/api/partner/events/${eventId}/purchases`,
      headers,
      payload: { buyerEmail: 'ana@example.com', cardNumber: card('0001') },
    });
  const lastSeat = () => publishedEventOf(pool, organizer, { capacity: '1' });

  beforeAll(async () => {
    vi.stubEnv('GATEWAY_TEST_DELAY_SCALE', '0.05');
    await seededAccounts(pool);
    participant = (await sessions(app)).participant;
    organizer = await userId(pool, 'organizer.a');
  });
  afterAll(async () => {
    vi.unstubAllEnvs();
    await app.close();
    await pool.end();
  });

  test('X05 the web and the API disputing the last seat sell it exactly once', async () => {
    for (let round = 0; round < 10; round += 1) {
      const eventId = await lastSeat();
      // Both purchases are held on the event row, so they really compete for it.
      const holder = await pool.connect();
      await holder.query('BEGIN');
      await holder.query('SELECT 1 FROM events WHERE id = $1 FOR UPDATE', [eventId]);
      const purchases = Promise.all([webBuy(eventId), apiBuy(eventId)]);
      try {
        await waitForLockWaiters(pool, 2);
      } finally {
        await holder.query('COMMIT');
        holder.release();
      }

      const [web, api] = await purchases;
      expect([
        [303, 409],
        [409, 202],
      ]).toContainEqual([web.statusCode, api.statusCode]);
      expect(await ticketRows(pool, eventId)).toHaveLength(1);
    }
  });

  test('X05 a ticket bought on the web is read by the API with the ID found by its code', async () => {
    const eventId = await lastSeat();
    expect((await webBuy(eventId)).statusCode).toBe(303);
    const page = await app.inject({
      url: '/my-tickets',
      cookies: { catraca_session: participant },
    });
    const row = new RegExp(`data-event-id="${eventId}"[^>]*data-code="([A-Z2-9]{8})"`);
    const code = row.exec(page.body)![1]!;
    const { id } = (await findTicketByCode(pool, code))!;
    await runWorkerUntil(pool, async () => (await ticketRows(pool, eventId))[0]!.processed);

    const read = await app.inject({ url: `/api/partner/tickets/${id}`, headers });
    expect([read.statusCode, read.json()]).toEqual([
      200,
      { ticketId: id, code, eventId, status: 'confirmed', checkedIn: false },
    ]);
  });
});

// The test container has no Docker: a stand-in records what the script asks of it. The
// real query runs in F04-V13.
describe('scripts/ticket-id-by-code.sh', () => {
  const script = resolve(import.meta.dirname, '../../scripts/ticket-id-by-code.sh');
  const dir = mkdtempSync(join(tmpdir(), 'ticket-id-'));
  const calls = join(dir, 'calls');

  beforeAll(() => {
    const fake = join(dir, 'docker');
    writeFileSync(
      fake,
      `#!/bin/sh\n{ echo "$*"; cat; } > "${calls}"\nprintf '%s' "$FAKE_OUTPUT"\nexit "$FAKE_STATUS"\n`,
    );
    chmodSync(fake, 0o755);
  });
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  function run(args: string[], output = '', status = 0) {
    rmSync(calls, { force: true });
    const env = {
      ...process.env,
      PATH: `${dir}:${process.env.PATH}`,
      FAKE_OUTPUT: output,
      FAKE_STATUS: String(status),
    };
    return spawnSync('sh', [script, ...args], { env, encoding: 'utf8' });
  }

  test('X05 the script prints only the ID, asking read-only with the code as a variable', () => {
    const result = run(['ABCD2345'], 'tkt_abc123def456\n');
    expect([result.status, result.stdout, result.stderr]).toEqual([0, 'tkt_abc123def456\n', '']);
    expect(readFileSync(calls, 'utf8')).toBe(
      'compose exec -T db psql -U catraca -d catraca -At -q -v ON_ERROR_STOP=1 -v code=ABCD2345 -f -\n' +
        'SET default_transaction_read_only = on;\n' +
        "SELECT id FROM tickets WHERE code = :'code';\n",
    );
  });

  test.each([
    ['no ticket', '', 0],
    ['a failed query', '', 3],
    ['a failure with output', 'tkt_abc123def456\n', 1],
  ])('X05 the script exits 1 without an ID on %s', (_case, output, status) => {
    const result = run(['ABCD2345'], output, status);
    expect([result.status, result.stdout]).toEqual([1, '']);
    expect(result.stderr).toContain('ticket-id-by-code:');
  });

  test.each([
    [[]],
    [['ABCD2345', 'ABCD2345']],
    [['']],
    [['ABCD234']],
    [['ABCD23456']],
    [['abcd2345']],
    [['ABCD234O']],
    [['ABCD234I']],
    [['ABCD2340']],
    [['ABCD2341']],
    [['ABCD234\n']],
    [["x' OR 1=1"]],
  ])('X05 the script exits 2 before touching the database for %j', (args) => {
    const result = run(args);
    expect([result.status, result.stdout]).toEqual([2, '']);
    expect(result.stderr).toContain('usage:');
    expect(() => readFileSync(calls)).toThrow();
  });
});
