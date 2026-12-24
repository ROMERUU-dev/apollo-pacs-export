import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { assertReceiptDocument } from '@apollo/receipt-core';
import { operationsApi, type Payment, type Quote, type TicketSettings } from '../../api/operations';
import { DesktopPlatformProvider } from '../../platform/desktop';
import { CashModule } from './CashModule';
import { chargeReceipt } from './chargeReceipt';

const noop = async () => {};
const open = { id: 'cash-1', status: 'open', opened_at: new Date().toISOString(), physical_mxn: '1000', physical_usd: '0' } as never;
const patient = { id: 'p1', first_name: 'Ana', last_name: 'Prueba' } as never;
const line = (id: string, name: string, total: string, net: string | null = total) => ({ id, name_snapshot: name, quantity: '1.00', currency: 'MXN' as const, unit_amount: total, line_total_mxn: total, net_mxn: net });
const quote: Quote = { id: '3f2a9c10-0000-4000-8000-000000000001', patient_id: 'p1', status: 'scheduled', total_mxn: '1650.00', payable_mxn: '1650.00', cancelled_line_ids: [], created_at: '', lines: [line('dx', 'Tórax PA', '450.00'), line('us', 'US Abdomen', '1200.00')] };
const payment: Payment = { id: '3f2a9c10-0000-4000-8000-000000000002', cash_session_id: 'cash-1', quote_id: quote.id, total_received_mxn: '1500.00', applied_mxn: '1200.00', change_mxn: '300.00', created_at: '2026-12-24T17:00:00Z', components: [{ method: 'cash', currency: 'MXN', amount: '1500.00', amount_mxn: '1500.00' }] };
const settings = { commercial_name: 'Radiodiagnóstico', show_logo: false, show_folio: true, show_patient: true, show_studies: true, show_line_prices: true, show_subtotal: true, show_total: true, show_currency: true, show_exchange_rate: true, show_payment_method: true, paper_width: '80mm' } as TicketSettings;
const base = { access: { unlocked: true, mode: 'oidc_reauthentication' as const }, open, quotes: [quote], patients: [patient], movements: [], payments: [], busy: false, onUnlock: noop, onLock: noop, onOpen: noop, onMovement: noop, onClose: noop };
const select = () => fireEvent.click(screen.getByText('Prueba, Ana'));
const total = () => screen.getByTestId('pay-total').textContent;

afterEach(() => vi.restoreAllMocks());

describe('Cobro en Caja', () => {
  it('starts with the exact amount and shows the change of a suggested bill', () => {
    render(<CashModule {...base} onCharge={vi.fn()} />); select();
    expect(screen.getByLabelText('Efectivo recibido')).toHaveValue(1650);
    fireEvent.click(within(screen.getByRole('group', { name: 'Con cuánto paga' })).getByRole('button', { name: /2,000\.00/ }));
    expect(screen.getByTestId('pay-change').textContent).toMatch(/350\.00/);
  });

  it('charges only the ultrasound', () => {
    const onCharge = vi.fn(async () => undefined);
    render(<CashModule {...base} onCharge={onCharge} />); select();
    fireEvent.click(screen.getByRole('button', { name: 'Cobrar solo US Abdomen' }));
    expect(total()).toMatch(/1,200\.00/);
    fireEvent.click(screen.getByRole('button', { name: 'Cobrar' }));
    expect(onCharge).toHaveBeenCalledWith({ quote, prices: { dx: '0.00', us: '1200.00' }, payment: { amount: '1200.00', currency: 'MXN', method: 'cash' } });
  });

  it('gives 50 %, takes it back and charges an agreed amount typed key by key', () => {
    render(<CashModule {...base} onCharge={vi.fn()} />); select();
    fireEvent.click(screen.getByRole('button', { name: '50%' }));
    expect(total()).toMatch(/825\.00/);
    fireEvent.click(screen.getByRole('button', { name: 'Ninguno' }));
    expect(total()).toMatch(/1,650\.00/);
    fireEvent.click(screen.getByRole('button', { name: 'Cobrar solo US Abdomen' }));
    const agreed = screen.getByLabelText('Cobrar solo esta cantidad');
    for (const value of ['0', '0.5', '200']) fireEvent.change(agreed, { target: { value } });
    expect(total()).toMatch(/\$200\.00/);
    expect(screen.getAllByText('Sin cobro')).toHaveLength(1);
    fireEvent.change(agreed, { target: { value: '' } });
    expect(total()).toMatch(/1,200\.00/);
  });

  it('registers a 100 % discount without a payment and lets it be undone', async () => {
    vi.spyOn(operationsApi, 'ticketSettings').mockResolvedValue(settings);
    const onCharge = vi.fn(async () => ({ quote: { ...quote, status: 'paid', payable_mxn: '0.00', lines: [line('dx', 'Tórax PA', '450.00', '0.00'), line('us', 'US Abdomen', '1200.00', '0.00')] } }));
    render(<CashModule {...base} onCharge={onCharge} />); select();
    fireEvent.click(screen.getByRole('button', { name: '100%' }));
    fireEvent.click(screen.getByRole('button', { name: 'Registrar sin cobro' }));
    expect(onCharge).toHaveBeenLastCalledWith({ quote, prices: { dx: '0.00', us: '0.00' } });
    fireEvent.click(await screen.findByRole('button', { name: 'Deshacer' }));
    expect(onCharge).toHaveBeenLastCalledWith(expect.objectContaining({ prices: { dx: '450.00', us: '1200.00' } }));
  });

  it('hides discounts until the quote is scheduled', () => {
    render(<CashModule {...base} quotes={[{ ...quote, lines: [line('dx', 'Tórax PA', '1650.00', null)] }]} onCharge={vi.fn()} />); select();
    expect(screen.queryByRole('group', { name: 'Descuento' })).toBeNull();
    expect(screen.getByText('Para dar descuento, primero agenda la orden.')).toBeInTheDocument();
  });

  it('does not let the price drop below what was already paid', () => {
    render(<CashModule {...base} quotePayments={[{ ...payment, applied_mxn: '500.00' }]} onCharge={vi.fn()} />); select();
    fireEvent.click(screen.getByRole('button', { name: '100%' }));
    expect(screen.getByRole('alert').textContent).toMatch(/Ya se abonaron/);
  });
});

describe('Ticket del cobro', () => {
  const discounted: Quote = { ...quote, payable_mxn: '1200.00', status: 'paid', lines: [line('dx', 'Tórax PA', '450.00', '0.00'), line('us', 'US Abdomen', '1200.00')] };
  const platform = (printJob: ReturnType<typeof vi.fn>) => async () => ({
    status: { environment: 'macos', bridgeState: 'connected', capabilities: { printing: true, cashDrawer: true, printerStatus: true, deviceSettings: true } },
    bridge: { printJob, getCapabilities: async () => ({ capabilities: { printing: true } }), getDeviceProfile: async () => ({ selectedPrinterId: 'ec', ticket: { width: '80mm', cutMode: 'full', logoEnabled: false } }) },
  }) as never;

  it('prints by itself once in the Mac app after a real charge', async () => {
    vi.spyOn(operationsApi, 'ticketSettings').mockResolvedValue(settings);
    const printJob = vi.fn(async () => ({ status: 'accepted' }));
    render(<DesktopPlatformProvider factory={platform(printJob)}><CashModule {...base} onCharge={async () => ({ quote: discounted, payment })} /></DesktopPlatformProvider>);
    await waitFor(() => {}); select();
    fireEvent.click(screen.getByRole('button', { name: 'Cobrar' }));
    expect(await screen.findByText('Ticket enviado a la impresora.')).toBeInTheDocument();
    expect(printJob).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Entrega de cambio').nextSibling?.textContent).toMatch(/300\.00/);
  });

  it('says why the ticket did not come out, and keeps the charge', async () => {
    vi.spyOn(operationsApi, 'ticketSettings').mockResolvedValue(settings);
    const printJob = vi.fn(async () => { throw new Error('ALTOS está abierto'); });
    render(<DesktopPlatformProvider factory={platform(printJob)}><CashModule {...base} onCharge={async () => ({ quote: discounted, payment })} /></DesktopPlatformProvider>);
    await waitFor(() => {}); select();
    fireEvent.click(screen.getByRole('button', { name: 'Cobrar' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/El ticket no salió\. ALTOS está abierto/);
    expect(screen.getByText('Cobro registrado')).toBeInTheDocument();
  });

  it.each([['cash', 'Cobrar', 1], ['card', /con tarjeta/, 0]] as const)('paying by %s prints the ticket and only cash opens the drawer', async (method, button, opened) => {
    vi.spyOn(operationsApi, 'ticketSettings').mockResolvedValue(settings);
    const printJob = vi.fn(async () => ({ status: 'accepted' }));
    const onCashCollected = vi.fn(async () => undefined);
    const onCharge = vi.fn(async () => ({ quote: discounted, payment }));
    render(<DesktopPlatformProvider factory={platform(printJob)}><CashModule {...base} onCharge={onCharge} onCashCollected={onCashCollected} /></DesktopPlatformProvider>);
    await waitFor(() => {}); select();
    fireEvent.click(screen.getByRole('button', { name: button }));
    expect(await screen.findByText('Ticket enviado a la impresora.')).toBeInTheDocument();
    expect(onCharge).toHaveBeenCalledWith(expect.objectContaining({ payment: expect.objectContaining({ method }) }));
    expect(printJob).toHaveBeenCalledTimes(1);
    expect(onCashCollected).toHaveBeenCalledTimes(opened);
  });

  it('keeps the drawer closed when the charge fails, and says when it did not open', async () => {
    vi.spyOn(operationsApi, 'ticketSettings').mockResolvedValue(settings);
    const onCashCollected = vi.fn(async () => 'No se abrió el cajón: ALTOS está abierto');
    const onCharge = vi.fn<() => Promise<{ quote: Quote; payment: Payment } | undefined>>(async () => undefined);
    render(<CashModule {...base} onCharge={onCharge} onCashCollected={onCashCollected} />); select();
    fireEvent.click(screen.getByRole('button', { name: 'Cobrar' }));
    await waitFor(() => expect(onCharge).toHaveBeenCalledTimes(1));
    expect(onCashCollected).not.toHaveBeenCalled();
    onCharge.mockResolvedValue({ quote: discounted, payment });
    fireEvent.click(screen.getByRole('button', { name: 'Cobrar' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/No se abrió el cajón/);
    expect(screen.getByText('Cobro registrado')).toBeInTheDocument();
  });

  it('is a valid receipt with folio, patient, discount, change and balance', () => {
    const receipt = chargeReceipt({ settings, quote: discounted, patient, payment });
    expect(() => assertReceiptDocument(receipt)).not.toThrow();
    expect(receipt.reference).toBe('3F2A9C10');
    expect(receipt.header?.lines).toContain('Paciente: Prueba, Ana');
    expect(receipt.lines[0].description).toBe('Tórax PA (sin cobro)');
    expect([receipt.subtotal.amount, receipt.total.amount, receipt.change?.amount]).toEqual(['1650.00', '1200.00', '300.00']);
    const partial = chargeReceipt({ settings, quote, patient, payment: { ...payment, applied_mxn: '500.00', change_mxn: '0.00' }, earlierPayments: [{ ...payment, id: 'x', applied_mxn: '150.00' }] });
    expect(() => assertReceiptDocument(partial)).not.toThrow();
    expect(partial.payments[0]).toEqual({ method: 'other', label: 'Abono anterior', amount: { currency: 'MXN', amount: '150.00' } });
    expect(partial.footer?.lines[0]).toMatch(/Saldo pendiente: \$1,000\.00/);
  });
});
