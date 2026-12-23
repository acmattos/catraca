import { describe, expect, test } from 'vitest';
import { ConfigError, loadConfig } from '../../src/config.js';
import {
  FAST_DELAY,
  scheduledDelayMs,
  simulate,
  SLOW_DELAY,
} from '../../src/domain/payments/gateway.js';

const card = (ending: string) => `400000000000${ending}`;
const lowest = () => 0;
const highest = () => 1 - Number.EPSILON;

const TABLE = [
  ['0001', 'approved', 2_000, 5_000],
  ['0002', 'declined', 2_000, 5_000],
  ['0003', 'approved', 30_000, 40_000],
  ['0004', 'declined', 30_000, 40_000],
  ['0005', 'declined', 2_000, 5_000],
  ['0000', 'declined', 2_000, 5_000],
  ['9999', 'declined', 2_000, 5_000],
] as const;

describe('simulated gateway', () => {
  test('F03-C07 the promised intervals are 2 to 5 s and 30 to 40 s', () => {
    expect(FAST_DELAY).toEqual({ promised: [2_000, 5_000], drawn: [2_500, 4_000] });
    expect(SLOW_DELAY).toEqual({ promised: [30_000, 40_000], drawn: [30_500, 39_000] });
  });

  test.each(TABLE)(
    'F03-C07 final %s is %s, due within %i to %i ms, at any draw',
    (ending, outcome, min, max) => {
      for (const random of [lowest, () => 0.5, highest]) {
        const answer = simulate(card(ending), random);
        expect(answer.outcome).toBe(outcome);
        const due = scheduledDelayMs(answer.delayMs, 1);
        expect(due).toBeGreaterThanOrEqual(min);
        expect(due).toBeLessThanOrEqual(max);
      }
    },
  );

  test('F03-C07 the answer is scheduled for the drawn delay, scaled only by the factor', () => {
    expect(simulate(card('0001'), lowest).delayMs).toBe(2_500);
    expect(simulate(card('0001'), highest).delayMs).toBe(4_000);
    expect(simulate(card('0003'), lowest).delayMs).toBe(30_500);
    expect(simulate(card('0003'), highest).delayMs).toBe(39_000);
    expect(scheduledDelayMs(30_500, 1)).toBe(30_500);
    expect(scheduledDelayMs(30_500, 0.1)).toBe(3_050);
  });

  test('F03-C07 the reduced delay is refused outside NODE_ENV=test and absent by default', () => {
    const base = { DATABASE_URL: 'postgres://db/catraca' };
    expect(loadConfig(base).gatewayDelayScale).toBe(1);
    for (const NODE_ENV of [undefined, 'production', 'development']) {
      expect(() => loadConfig({ ...base, NODE_ENV, GATEWAY_TEST_DELAY_SCALE: '0.1' })).toThrow(
        ConfigError,
      );
    }
  });
});
