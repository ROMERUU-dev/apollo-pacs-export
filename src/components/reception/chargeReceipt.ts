import type { ReceiptDocument } from '@apollo/receipt-core';
import type { Patient, Payment, Quote, TicketSettings } from '../../api/operations';
import { patientListName } from '../../domain/reception';
import { fromCents, toCents } from '../../domain/charge';
import { receiptFacility, receiptTextLines } from './ticketPreviewReceipt';

const mxn = (cents: number) => ({ currency: 'MXN' as const, amount: fromCents(cents) });
const pesos = (cents: number) => new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(cents / 100);

export const quoteFolio = (quoteId: string) => quoteId.slice(0, 8).toUpperCase();

/**
 * Ticket of a real charge. `earlierPayments` are the ones made before this one for the same quote.
 * The Mac app prints neither customer nor adjustments, so the patient goes in the header and each
 * discount next to its study. It also prints the kind as a title: "voucher" reads fine in Spanish,
 * "payment" does not.
 */
export function chargeReceipt({ settings, quote, patient, payment, earlierPayments = [], logoReference, now = new Date() }: {
  settings: TicketSettings; quote: Quote; patient?: Patient; payment?: Payment; earlierPayments?: Payment[]; logoReference?: string; now?: Date;
}): ReceiptDocument {
  const lines = quote.lines.filter((line) => !quote.cancelled_line_ids?.includes(line.id)).map((line) => {
    const base = toCents(line.line_total_mxn); const net = line.net_mxn == null ? base : toCents(line.net_mxn);
    return { line, base, net };
  });
  const subtotal = lines.reduce((sum, item) => sum + item.base, 0);
  const total = quote.payable_mxn == null ? lines.reduce((sum, item) => sum + item.net, 0) : toCents(quote.payable_mxn);
  const earlier = earlierPayments.reduce((sum, item) => sum + toCents(item.applied_mxn), 0);
  const balance = Math.max(0, total - earlier - (payment ? toCents(payment.applied_mxn) : 0));
  const rate = payment?.components.find((item) => item.currency === 'USD')?.mxn_per_usd;
  const discounted = (base: number, net: number) => net >= base ? '' : net === 0 ? ' (sin cobro)' : ` (descuento ${pesos(base - net)})`;
  const header = receiptTextLines(settings.header_text, settings.show_patient && patient ? `Paciente: ${patientListName(patient)}` : undefined);
  const footer = receiptTextLines(
    balance > 0 ? `Saldo pendiente: ${pesos(balance)}` : undefined,
    settings.show_exchange_rate && rate ? `1 USD = ${Number(rate).toFixed(2)} MXN` : undefined,
    settings.footer_text, settings.final_message,
  );
  return {
    version: 1,
    kind: 'voucher',
    documentId: payment?.id ?? quote.id,
    ...(settings.show_folio ? { reference: quoteFolio(quote.id) } : {}),
    issuedAt: payment?.created_at ?? now.toISOString(),
    facility: receiptFacility(settings, logoReference),
    ...(header.length ? { header: { lines: header } } : {}),
    lines: settings.show_studies ? lines.map(({ line, base, net }) => {
      const quantity = Number(line.quantity) || 1;
      return { description: `${line.name_snapshot}${discounted(base, net)}`.slice(0, 240), quantity: String(quantity), unitAmount: mxn(Math.round(base / quantity)), total: mxn(base) };
    }) : [],
    subtotal: mxn(subtotal),
    adjustments: subtotal > total ? [{ type: 'other', label: 'Descuento', amount: mxn(subtotal - total) }] : [],
    total: mxn(total),
    payments: [
      ...(earlier > 0 ? [{ method: 'other' as const, label: 'Abono anterior', amount: mxn(earlier) }] : []),
      ...(payment && settings.show_payment_method ? payment.components.map((item) => ({
        method: item.method, label: item.method === 'cash' ? 'Efectivo' : 'Tarjeta',
        amount: { currency: item.currency, amount: Number(item.amount).toFixed(2) },
      })) : []),
    ],
    ...(payment && Number(payment.change_mxn) > 0 ? { change: mxn(toCents(payment.change_mxn)) } : {}),
    ...(footer.length ? { footer: { lines: footer } } : {}),
  };
}
