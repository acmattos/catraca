import pg from 'pg';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { buildApp } from '../../src/app.js';
import { updateEvent } from '../../src/services/events.js';
import { purchaseTicket } from '../../src/services/purchase.js';
import {
  createDraft,
  eventFields,
  eventRow,
  seededAccounts,
  sessions,
} from './events-helpers.js';
import { testDatabaseUrl } from './helpers.js';
import { postForm } from './identity-helpers.js';
import {
  card,
  insertPendingRow,
  occupied,
  publishedEventOf,
  ticketRows,
  userId,
  waitForLockWaiters,
} from './tickets-helpers.js';

const MESSAGE = 'A lotação não pode ficar menor que as vagas ocupadas';

describe('capacity against occupied seats', () => {
  const pool = new pg.Pool({ connectionString: testDatabaseUrl(), max: 20 });
  const app = buildApp({ pool });
  let who: Awaited<ReturnType<typeof sessions>>;
  let organizer: string;
  let participant: string;

  const purchase = (eventId: string) =>
    purchaseTicket(pool, {
      eventId,
      buyer: { channel: 'web', participantId: participant },
      cardNumber: card('0001'),
    });
  const resize = (eventId: string, capacity: number) =>
    updateEvent(pool, eventId, organizer, { ...eventFields, capacity: String(capacity) });
  const edit = (eventId: string, fields: Partial<typeof eventFields>) =>
    postForm(app, `/organizer/events/${eventId}`, { ...eventFields, ...fields }, who.a);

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

  test('F03-C11 pending and confirmed seats limit the capacity; declined do not', async () => {
    const id = await publishedEventOf(pool, organizer, { capacity: '4' });
    for (let i = 0; i < 3; i += 1) await purchase(id);
    const [first, second] = await ticketRows(pool, id);
    await pool.query(`UPDATE tickets SET status = 'confirmed' WHERE id = $1`, [first!.id]);
    await pool.query(`UPDATE tickets SET status = 'declined' WHERE id = $1`, [second!.id]);

    const before = await eventRow(pool, id);
    const refused = await edit(id, { name: 'Changed', capacity: '1' });
    expect(refused.statusCode).toBe(409);
    expect(refused.body).toContain(MESSAGE);
    expect(refused.body).toContain('name="name" value="Changed"');
    expect(await eventRow(pool, id)).toEqual(before);

    expect((await edit(id, { capacity: '2' })).statusCode).toBe(303);
    expect((await edit(id, { capacity: '9' })).statusCode).toBe(303);
    expect((await eventRow(pool, id)).capacity).toBe(9);
  });

  test('F03-C11 the edit counts the seats after the event lock', async () => {
    const id = await publishedEventOf(pool, organizer, { capacity: '3' });
    const holder = await pool.connect();
    try {
      await holder.query('BEGIN');
      await holder.query('SELECT 1 FROM events WHERE id = $1 FOR UPDATE', [id]);
      const waiting = resize(id, 1);
      await waitForLockWaiters(pool, 1);
      await insertPendingRow(holder, id, participant, 'HELDONE2');
      await insertPendingRow(holder, id, participant, 'HELDTWO2');
      await holder.query('COMMIT');
      expect(await waiting).toEqual({ outcome: 'below_occupied', message: MESSAGE });
      expect((await eventRow(pool, id)).capacity).toBe(3);
    } finally {
      holder.release();
    }
  });

  test('F03-C11 purchases racing a reduction never leave more seats than the capacity', async () => {
    const seen = new Set<string>();
    for (let round = 0; round < 12; round += 1) {
      const id = await publishedEventOf(pool, organizer, { capacity: '5' });
      // The reduction enters the queue at a different position in each round.
      const operations: Array<Promise<unknown>> = [];
      let reduction: ReturnType<typeof resize> | undefined;
      for (let i = 0; i <= 8; i += 1) {
        if (i === round % 9) operations.push((reduction = resize(id, 2)));
        if (i < 8) operations.push(purchase(id));
      }
      await Promise.all(operations);

      const { outcome } = await reduction!;
      const { capacity } = await eventRow(pool, id);
      const seats = await occupied(pool, id);
      seen.add(outcome);
      expect(capacity).toBe(outcome === 'updated' ? 2 : 5);
      expect(seats).toBe(capacity);
    }
    console.log(`outcomes of the racing reduction: ${[...seen].sort().join(', ')}`);
  });

  test('X03 publication opens the sale, seats limit the edit and price changes look forward', async () => {
    const id = await createDraft(app, who.a, { capacity: '2' });
    await expect(purchase(id)).resolves.toEqual({ ok: false, reason: 'event_not_available' });
    await postForm(app, `/organizer/events/${id}/publish`, {}, who.a);
    await expect(purchase(id)).resolves.toMatchObject({ ok: true });
    await expect(purchase(id)).resolves.toMatchObject({ ok: true });
    await expect(purchase(id)).resolves.toEqual({ ok: false, reason: 'sold_out' });
    expect((await edit(id, { capacity: '1' })).statusCode).toBe(409);
    expect((await edit(id, { capacity: '3', price: '150,00' })).statusCode).toBe(303);
    await expect(purchase(id)).resolves.toMatchObject({ ok: true });
    expect((await ticketRows(pool, id)).map((row) => row.price_cents)).toEqual([
      10000, 10000, 15000,
    ]);
  });
});
