/** Amounts Caja works out before charging. Prices are kept in whole centavos to avoid rounding drift. */

export const toCents = (value: string | number) => Math.round(Number(value) * 100);
export const fromCents = (cents: number) => (cents / 100).toFixed(2);

const BILLS = { MXN: [50, 100, 200, 500, 1000], USD: [5, 10, 20, 50, 100] } as const;

/**
 * What a patient is likely to hand over for this amount: the next total that can be made with one
 * kind of bill ($300 → $400, $500, $1,000). The exact amount is not included.
 */
export function suggestedCash(amount: number, currency: 'MXN' | 'USD'): number[] {
  if (!(amount > 0)) return [];
  const cents = toCents(amount);
  const totals = BILLS[currency].map((bill) => Math.ceil(cents / (bill * 100)) * bill);
  return [...new Set(totals)].filter((total) => total * 100 > cents).sort((a, b) => a - b).slice(0, 4);
}

export interface PricedLine { id: string; base: number }
export type LinePrices = Record<string, number>;

export const sumPrices = (prices: LinePrices) => Object.values(prices).reduce((sum, price) => sum + price, 0);

/** Studies being charged. When none is, a new price applies to all of them. */
function targetLines(lines: PricedLine[], prices: LinePrices): PricedLine[] {
  const charged = lines.filter((line) => prices[line.id] > 0);
  return charged.length ? charged : lines;
}

/** Takes a percentage off the list price of the studies being charged. */
export function withPercentOff(lines: PricedLine[], prices: LinePrices, percent: number): LinePrices {
  const next = { ...prices };
  for (const line of targetLines(lines, prices)) next[line.id] = Math.round(line.base * (100 - percent) / 100);
  return next;
}

/** Splits an agreed total among the studies being charged, in proportion to their list price. */
export function withTotal(lines: PricedLine[], prices: LinePrices, totalCents: number): LinePrices {
  const targets = targetLines(lines, prices).filter((line) => line.base > 0);
  const base = targets.reduce((sum, line) => sum + line.base, 0);
  const next: LinePrices = Object.fromEntries(lines.map((line) => [line.id, 0]));
  let pending = Math.min(Math.max(0, totalCents), base);
  let pendingBase = base;
  for (const line of targets) {
    const price = Math.round(pending * line.base / pendingBase);
    next[line.id] = price; pending -= price; pendingBase -= line.base;
  }
  return next;
}

export const listPrices = (lines: PricedLine[]): LinePrices => Object.fromEntries(lines.map((line) => [line.id, line.base]));
export const onlyLine = (lines: PricedLine[], id: string): LinePrices => Object.fromEntries(lines.map((line) => [line.id, line.id === id ? line.base : 0]));
