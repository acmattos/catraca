/** For display: `R$ 1.234,50`, with an ordinary space (U+0020). */
export function formatMoney(cents: number): string {
  const [reais, rest] = centsToInput(cents).split(',') as [string, string];
  return `R$ ${reais.replace(/\B(?=(\d{3})+$)/g, '.')},${rest}`;
}

/** For a form field: `1234,50`, a value the event validation accepts back. */
export function centsToInput(cents: number): string {
  return `${Math.trunc(cents / 100)},${String(cents % 100).padStart(2, '0')}`;
}
