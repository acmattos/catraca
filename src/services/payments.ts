import type { Pool } from 'pg';
import { lockEvent } from '../db/events.js';
import {
  findOpenJobOutcome,
  findTicketById,
  finishJob,
  listDueJobs,
  resolvePendingTicket,
} from '../db/tickets.js';
import { withTransaction } from '../db/tx.js';

export type PaymentResult = 'applied' | 'ignored';

/**
 * Applies the gateway answer of one ticket. Repeating it changes nothing: only the open
 * job of a pending ticket of a published event has any effect.
 */
export function applyPaymentResult(pool: Pool, ticketId: string): Promise<PaymentResult> {
  return withTransaction(pool, async (client): Promise<PaymentResult> => {
    // The event of a ticket never changes, so it can be read before the lock.
    const ticket = await findTicketById(client, ticketId);
    if (!ticket) return 'ignored';
    // Same order as every other writer: the event row first.
    const event = await lockEvent(client, ticket.eventId);
    const outcome = await findOpenJobOutcome(client, ticketId);
    if (!outcome) return 'ignored';

    const status = outcome === 'approved' ? 'confirmed' : 'declined';
    const applied =
      event?.status === 'published' && (await resolvePendingTicket(client, ticketId, status));
    await finishJob(client, ticketId);
    return applied ? 'applied' : 'ignored';
  });
}

/** One worker cycle. A job that fails stays open and is tried again in the next one. */
export async function processDueJobs(
  pool: Pool,
): Promise<Array<{ ticketId: string; result: PaymentResult }>> {
  const processed: Array<{ ticketId: string; result: PaymentResult }> = [];
  for (const ticketId of await listDueJobs(pool)) {
    try {
      processed.push({ ticketId, result: await applyPaymentResult(pool, ticketId) });
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      console.error(`payment job ${ticketId} failed: ${reason}`);
    }
  }
  return processed;
}
