import { describe, expect, test } from 'vitest';
import { formatDateTime, parseLocalDateTime, toLocalDateTime } from '../../src/domain/events/time.js';
import { validateEvent } from '../../src/domain/events/validation.js';
import { centsToInput, formatMoney } from '../../src/domain/money.js';

const NOW = new Date('2030-01-10T12:00:00-03:00');
const valid = {
  name: ' Jazz no Porão ',
  startsAt: '2030-01-10T12:01',
  location: ' Porão ',
  capacity: '2',
  price: '100,00',
};
const check = (override: Record<string, unknown>) => validateEvent({ ...valid, ...override }, NOW);

describe('event validation (R01)', () => {
  test('F02-C01 accepts a valid event, trimmed, in -03:00 and in cents', () => {
    expect(check({})).toEqual({
      ok: true,
      data: {
        name: 'Jazz no Porão',
        startsAt: new Date('2030-01-10T15:01:00Z'),
        location: 'Porão',
        capacity: 2,
        priceCents: 10000,
      },
    });
  });

  test.each([
    { name: '' },
    { name: '   ' },
    { name: 'a\0b' },
    { name: undefined },
    { name: ['a', 'b'] },
    { location: '  ' },
    { startsAt: '' },
    { startsAt: '2030-02-30T10:00' },
    { startsAt: '2030-13-01T10:00' },
    { startsAt: '2030-01-11T24:00' },
    { startsAt: '2030-01-11' },
    { startsAt: '2030-01-11T10:00Z' },
    { startsAt: '2030-01-10T12:00' },
    { startsAt: '2030-01-10T11:59' },
    { startsAt: '2020-01-01T20:00' },
    { capacity: '' },
    { capacity: '0' },
    { capacity: '1.5' },
    { capacity: '-1' },
    { capacity: '+1' },
    { capacity: ' 2' },
    { capacity: '1e3' },
    { capacity: 'abc' },
    { capacity: '2147483648' },
    { capacity: 2 },
    { price: '' },
    { price: '0' },
    { price: '0,00' },
    { price: '-1' },
    { price: 'abc' },
    { price: '1,234' },
    { price: '1.000,00' },
    { price: '10,' },
    { price: '21474836,48' },
    { price: '9'.repeat(400) },
  ])('F02-C02 rejects %j', (override) => {
    expect(check(override).ok).toBe(false);
  });

  test.each([
    ['100', 10000],
    ['100,00', 10000],
    ['100.00', 10000],
    ['0,01', 1],
    ['19,9', 1990],
    ['1234567,89', 123456789],
    ['21474836,47', 2147483647],
  ])('F02-C02 reads the price %s as %i cents', (price, cents) => {
    expect(check({ price })).toMatchObject({ ok: true, data: { priceCents: cents } });
  });

  test('F02-C02 accepts the largest representable capacity', () => {
    expect(check({ capacity: '2147483647' })).toMatchObject({ ok: true });
  });

  test('formats money and time the way the product shows them', () => {
    expect(formatMoney(35000)).toBe('R$ 350,00');
    expect(formatMoney(5)).toBe('R$ 0,05');
    expect(formatMoney(2147483647)).toBe('R$ 21.474.836,47');
    expect(centsToInput(123456)).toBe('1234,56');
    const date = parseLocalDateTime('2030-12-01T23:30')!;
    expect(date.toISOString()).toBe('2030-12-02T02:30:00.000Z');
    expect(toLocalDateTime(date)).toBe('2030-12-01T23:30');
    expect(formatDateTime(date)).toBe('01/12/2030 às 23:30');
  });
});
