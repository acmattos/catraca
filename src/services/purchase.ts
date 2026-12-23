import type { Pool } from 'pg';
import { loadConfig } from '../config.js';
import { lockEvent } from '../db/events.js';
import {
  insertPaymentJob,
  insertPendingTicket,
  occupiedSeats,
  type Buyer,
} from '../db/tickets.js';
import { withTransaction } from '../db/tx.js';
import { newId } from '../domain/ids.js';
import { scheduledDelayMs, simulate } from '../domain/payments/gateway.js';
import { newTicketCode } from '../domain/tickets/code.js';
import { availableSeats } from '../domain/tickets/occupancy.js';
import { isCardNumber } from '../domain/tickets/validation.js';

export type { Buyer } from '../db/tickets.js';

export interface PurchaseRequest {
  eventId: string;
  buyer: Buyer;
  /** Used only to decide the simulated answer: never stored or logged. */
  cardNumber: string;
}

export type PurchaseResult =
  | { ok: true; ticket: { id: string; code: string; status: 'pending' } }
  | { ok: false; reason: 'event_not_available' | 'sold_out' };

const CODE_ATTEMPTS = 5;

/**
 * The only way to sell a ticket, on any channel. It reserves the seat and schedules the
 * payment in one transaction, and returns without waiting for the gateway.
 * Callers validate the card number first.
 */
export function purchaseTicket(
  pool: Pool,
  { eventId, buyer, cardNumber }: PurchaseRequest,
): Promise<PurchaseResult> {
  // A programming error; the message must not carry the value.
  if (!isCardNumber(cardNumber)) throw new Error('purchaseTicket: invalid card number');
  const { outcome, delayMs } = simulate(cardNumber, Math.random);
  const delay = scheduledDelayMs(delayMs, loadConfig(process.env).gatewayDelayScale);

  return withTransaction(pool, async (client): Promise<PurchaseResult> => {
    // Purchases, edits and payment answers of one event queue up on this row.
    const event = await lockEvent(client, eventId);
    if (event?.status !== 'published') return { ok: false, reason: 'event_not_available' };
    // A separate statement: under Read Committed it sees what was committed while waiting.
    if (availableSeats(event, await occupiedSeats(client, eventId)) === 0) {
      return { ok: false, reason: 'sold_out' };
    }

    const id = newId('tkt');
    for (let attempt = 0; attempt < CODE_ATTEMPTS; attempt += 1) {
      const code = newTicketCode();
      const ticket = { id, code, eventId, buyer, priceCents: event.priceCents };
      if (await insertPendingTicket(client, ticket)) {
        await insertPaymentJob(client, id, outcome, delay);
        return { ok: true, ticket: { id, code, status: 'pending' } };
      }
    }
    throw new Error(`no free ticket code after ${CODE_ATTEMPTS} attempts`);
  });
}
