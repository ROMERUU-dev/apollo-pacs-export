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

/** Order states as Reception and the technician read them. */
export const ORDER_STATUS_LABELS: Record<string, string> = {
  registered: 'Registrado', scheduled: 'Programado', in_progress: 'En proceso', completed: 'Completado', cancelled: 'Cancelado',
};
export const orderStatusLabel = (status: string) => ORDER_STATUS_LABELS[status] ?? status;

export const PRIORITY_LABELS: Record<string, string> = { routine: 'Normal', urgent: 'Urgente', stat: 'STAT' };
export const priorityLabel = (priority?: string | null) => PRIORITY_LABELS[priority ?? 'routine'] ?? String(priority);

/** Cash movement kinds as the cashier reads them. */
export const CASH_MOVEMENT_LABELS: Record<string, string> = {
  payment: 'Cobro', change: 'Cambio entregado', deposit: 'Entrada', withdrawal: 'Egreso', opening: 'Fondo inicial', refund: 'Devolución',
};
export const cashMovementLabel = (kind: string) => CASH_MOVEMENT_LABELS[kind] ?? kind;

/** Lower-case without accents, so "lopez" finds "López". */
export function foldText(value: unknown): string {
  return String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

/** "López Núñez, María Elena" -- enough to tell two patients with the same apellido apart. */
export function patientListName(patient: { first_name: string; last_name: string; second_last_name?: string | null }): string {
  return `${[patient.last_name, patient.second_last_name].filter(Boolean).join(' ')}, ${patient.first_name}`;
}
