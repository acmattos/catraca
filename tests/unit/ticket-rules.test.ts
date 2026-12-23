import { describe, expect, test } from 'vitest';
import { newTicketCode } from '../../src/domain/tickets/code.js';
import { availableSeats } from '../../src/domain/tickets/occupancy.js';
import { isCardNumber } from '../../src/domain/tickets/validation.js';

describe('ticket rules', () => {
  test('F03-C02 a card number is exactly 16 digits', () => {
    expect(isCardNumber('4000000000000001')).toBe(true);
    for (const value of [
      '',
      '123',
      '400000000000001',
      '40000000000000011',
      '40000000000000a1',
      '4000 0000 0000 0001',
      '4000000000000001\n',
      ' 4000000000000001',
      '４０００００００００００００００１',
      4000000000000001,
      ['4000000000000001'],
      undefined,
    ]) {
      expect(isCardNumber(value), JSON.stringify(value)).toBe(false);
    }
  });

  test('F03-C08 codes have 8 unambiguous characters', () => {
    const codes = Array.from({ length: 1_000 }, newTicketCode);
    for (const code of codes) expect(code).toMatch(/^[A-HJ-NP-Z2-9]{8}$/);
    expect(new Set(codes).size).toBe(codes.length);
  });

  test('F03-C09 available seats never go below zero and are zero when cancelled', () => {
    expect(availableSeats({ capacity: 3, status: 'published' }, 1)).toBe(2);
    expect(availableSeats({ capacity: 1, status: 'published' }, 1)).toBe(0);
    expect(availableSeats({ capacity: 1, status: 'published' }, 2)).toBe(0);
    expect(availableSeats({ capacity: 3, status: 'cancelled' }, 0)).toBe(0);
  });
});
