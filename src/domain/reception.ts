import type { CashMovement, CatalogItem, Payment } from '../api/operations';

export function catalogTotalMxn(items: CatalogItem[], mxnPerUsd?: number): number {
  return items.reduce((total, item) => total + Number(item.amount) * (item.currency === 'USD' ? (mxnPerUsd ?? 0) : 1), 0);
}

export function paymentPreview(amount: number, debtMxn: number, currency: 'MXN' | 'USD', method: 'cash' | 'card', mxnPerUsd?: number) {
  const receivedMxn = amount * (currency === 'USD' ? (mxnPerUsd ?? 0) : 1);
  return { receivedMxn, changeMxn: method === 'cash' ? Math.max(0, receivedMxn - debtMxn) : 0 };
}

export function cashSummary(movements: CashMovement[], payments: Payment[]) {
  return {
    ingresos: movements.filter((item) => Number(item.amount_mxn) > 0).reduce((sum, item) => sum + Number(item.amount_mxn), 0),
    egresos: Math.abs(movements.filter((item) => Number(item.amount_mxn) < 0).reduce((sum, item) => sum + Number(item.amount_mxn), 0)),
    tarjetas: payments.flatMap((item) => item.components).filter((item) => item.method === 'card').reduce((sum, item) => sum + Number(item.amount_mxn), 0),
  };
}

/**
 * A card payment cannot leave change (the API answers 409), so it is capped at the balance.
 * Paying the exact balance in USD rounds up by up to half a cent: that is tolerated (the API
 * absorbs a sub-cent overage too). Returns the most the card may charge in its currency, or
 * undefined when the amount is fine.
 */
export function cardOverpayLimit(amount: number, debtMxn: number, currency: 'MXN' | 'USD', mxnPerUsd?: number): number | undefined {
  if (currency === 'MXN') return amount > debtMxn + 0.000001 ? debtMxn : undefined;
  if (!mxnPerUsd) return undefined;
  const maxUsd = Math.ceil((debtMxn / mxnPerUsd) * 100) / 100;
  return amount > maxUsd + 0.000001 ? maxUsd : undefined;
}

/** Empty money fields mean zero (e.g. no dollars in the drawer), never a value the API rejects. */
export function moneyOrZero(value: FormDataEntryValue | null | undefined): string {
  const text = String(value ?? '').trim();
  return text === '' ? '0' : text;
}
