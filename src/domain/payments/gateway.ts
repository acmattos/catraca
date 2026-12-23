/** The simulated payment gateway: the last four digits decide the answer. */
export type PaymentOutcome = 'approved' | 'declined';

export interface Delay {
  /** The interval the product promises, in milliseconds. */
  promised: readonly [number, number];
  /** What is drawn: narrower, to leave room for the worker cycle. */
  drawn: readonly [number, number];
}

export const FAST_DELAY: Delay = { promised: [2_000, 5_000], drawn: [2_500, 4_000] };
export const SLOW_DELAY: Delay = { promised: [30_000, 40_000], drawn: [30_500, 39_000] };

const RULES: Record<string, { outcome: PaymentOutcome; delay: Delay }> = {
  '0001': { outcome: 'approved', delay: FAST_DELAY },
  '0002': { outcome: 'declined', delay: FAST_DELAY },
  '0003': { outcome: 'approved', delay: SLOW_DELAY },
  '0004': { outcome: 'declined', delay: SLOW_DELAY },
};

const OTHER = { outcome: 'declined', delay: FAST_DELAY } as const;

/** Pure: `random` returns a number in [0, 1). */
export function simulate(
  cardNumber: string,
  random: () => number,
): { outcome: PaymentOutcome; delayMs: number } {
  const { outcome, delay } = RULES[cardNumber.slice(-4)] ?? OTHER;
  const [min, max] = delay.drawn;
  return { outcome, delayMs: Math.round(min + random() * (max - min)) };
}

/** How long after the purchase the answer is due. `scale` is 1 outside tests. */
export function scheduledDelayMs(delayMs: number, scale: number): number {
  return Math.round(delayMs * scale);
}
