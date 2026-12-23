import { describe, expect, test } from 'vitest';
import {
  resolveCheckInMessage,
  type CheckInEvent,
  type CheckInTicket,
} from '../../src/domain/checkin/message.js';

const published: CheckInEvent = { status: 'published' };
const cancelled: CheckInEvent = { status: 'cancelled' };
const unused: CheckInTicket = { status: 'confirmed', checkedIn: false };
const used: CheckInTicket = { status: 'confirmed', checkedIn: true };
const unconfirmed = ['pending', 'declined', 'cancelled', 'refunded'] as const;

describe('check-in messages', () => {
  test('F05-C04 rule 1: a ticket that does not exist in this event is invalid', () => {
    expect(resolveCheckInMessage(published, null)).toBe('Ingresso inválido para este evento');
  });

  test('F05 rule 2: a cancelled event admits nobody', () => {
    expect(resolveCheckInMessage(cancelled, unused)).toBe('Evento cancelado');
  });

  test.each(unconfirmed)('F05-C03 rule 3: a %s ticket is not confirmed', (status) => {
    expect(resolveCheckInMessage(published, { status, checkedIn: false })).toBe(
      'Ingresso não confirmado',
    );
  });

  test('F05-C02 rule 4: a used ticket is refused', () => {
    expect(resolveCheckInMessage(published, used)).toBe('Ingresso já utilizado');
  });

  test('F05-C01 rule 5: a confirmed, unused ticket is admitted', () => {
    expect(resolveCheckInMessage(published, unused)).toBe('Entrada liberada');
  });

  test('F05 precedence: a missing ticket wins over a cancelled event', () => {
    expect(resolveCheckInMessage(cancelled, null)).toBe('Ingresso inválido para este evento');
  });

  test.each([...unconfirmed, 'confirmed'] as const)(
    'F05 precedence: a cancelled event wins over a %s ticket, used or not',
    (status) => {
      for (const checkedIn of [false, true]) {
        expect(resolveCheckInMessage(cancelled, { status, checkedIn })).toBe('Evento cancelado');
      }
    },
  );

  test.each(unconfirmed)('F05 precedence: a used %s ticket is not confirmed', (status) => {
    expect(resolveCheckInMessage(published, { status, checkedIn: true })).toBe(
      'Ingresso não confirmado',
    );
  });
});
