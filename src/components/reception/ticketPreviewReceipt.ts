import type { ReceiptDocument } from '@apollo/receipt-core';
import type { TicketSettings } from '../../api/operations';

const mxn = (amount: string) => ({ currency: 'MXN' as const, amount });
export const receiptTextLines = (...values: Array<string | undefined>) => values.flatMap((value) => (value ?? '').split('\n')).map((value) => value.trim()).filter(Boolean).slice(0, 10);

/** Clinic data printed at the top of every ticket. */
export function receiptFacility(settings: TicketSettings, logoReference?: string): ReceiptDocument['facility'] {
  return {
    name: settings.commercial_name || 'Radiodiagnóstico Puerto Peñasco',
    ...(settings.legal_name ? { legalName: settings.legal_name } : {}),
    ...(settings.tax_id ? { taxId: settings.tax_id } : {}),
    ...(settings.address ? { address: settings.address } : {}),
    ...(settings.phone ? { phone: settings.phone } : {}),
    ...(settings.show_logo && logoReference ? { logoReference } : {}),
  };
}

/** Sample receipt with the same values as the on-screen preview, for printing on the EC Line. */
export function ticketPreviewReceipt(settings: TicketSettings, options: { logoReference?: string; now?: Date } = {}): ReceiptDocument {
  const header = receiptTextLines('VISTA PREVIA · SIN VALIDEZ FISCAL', settings.header_text, settings.show_folio ? 'Folio Q-000042' : undefined, settings.show_patient ? 'Paciente: Persona de Prueba' : undefined);
  const footer = receiptTextLines(settings.show_exchange_rate ? '1 USD = 18.50 MXN' : undefined, settings.footer_text, settings.final_message);
  return {
    version: 1,
    kind: 'voucher',
    documentId: '30000000-0000-4000-8000-000000000042',
    reference: 'VISTA-PREVIA',
    issuedAt: (options.now ?? new Date()).toISOString(),
    facility: receiptFacility(settings, options.logoReference),
    ...(header.length ? { header: { lines: header } } : {}),
    lines: settings.show_studies ? [{ description: 'US ABDOMEN', quantity: '1', unitAmount: mxn('1200.00'), total: mxn('1200.00') }] : [],
    subtotal: mxn('1200.00'),
    adjustments: [],
    total: mxn('1200.00'),
    payments: settings.show_payment_method ? [{ method: 'cash', label: 'Efectivo', amount: mxn('1200.00') }] : [],
    ...(footer.length ? { footer: { lines: footer } } : {}),
  } as ReceiptDocument;
}
