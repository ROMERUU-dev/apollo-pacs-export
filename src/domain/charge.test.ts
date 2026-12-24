import { describe, expect, it } from 'vitest';
import { listPrices, onlyLine, suggestedCash, sumPrices, withPercentOff, withTotal } from './charge';

describe('suggestedCash', () => {
  it('suggests totals that can be made with Mexican bills', () => {
    expect(suggestedCash(300, 'MXN')).toEqual([400, 500, 1000]);
    expect(suggestedCash(500, 'MXN')).toEqual([600, 1000]);
    expect(suggestedCash(650, 'MXN')).toEqual([700, 800, 1000]);
    expect(suggestedCash(1650, 'MXN')).toEqual([1700, 1800, 2000]);
    expect(suggestedCash(1200, 'MXN')).toEqual([1500, 2000]);
  });
  it('covers odd cents, dollars and nothing to charge', () => {
    expect(suggestedCash(499.5, 'MXN')).toEqual([500, 600, 1000]);
    expect(suggestedCash(27.03, 'USD')).toEqual([30, 40, 50, 100]);
    expect(suggestedCash(0, 'MXN')).toEqual([]);
  });
});

describe('precios por estudio', () => {
  const lines = [{ id: 'dx', base: 45000 }, { id: 'us', base: 120000 }];
  const all = listPrices(lines);

  it('charges only one study', () => expect(onlyLine(lines, 'us')).toEqual({ dx: 0, us: 120000 }));

  it('takes the percentage off the studies being charged', () => {
    expect(withPercentOff(lines, all, 50)).toEqual({ dx: 22500, us: 60000 });
    expect(withPercentOff(lines, onlyLine(lines, 'us'), 50)).toEqual({ dx: 0, us: 60000 });
    expect(withPercentOff(lines, { dx: 0, us: 0 }, 50)).toEqual({ dx: 22500, us: 60000 });
  });

  it('splits an agreed total to the cent and never above the list price', () => {
    const agreed = withTotal(lines, all, 20000);
    expect(sumPrices(agreed)).toBe(20000);
    expect(withTotal(lines, onlyLine(lines, 'us'), 20000)).toEqual({ dx: 0, us: 20000 });
    expect(withTotal(lines, all, 999999)).toEqual(all);
    const thirds = [{ id: 'a', base: 33333 }, { id: 'b', base: 33333 }, { id: 'c', base: 33334 }];
    expect(sumPrices(withTotal(thirds, listPrices(thirds), 10000))).toBe(10000);
  });
});
