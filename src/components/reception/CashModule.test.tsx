import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { CashModule, isChargeableQuote } from './CashModule';

const noop = async () => {};
const base = { access: { unlocked: true, mode: 'oidc_reauthentication' as const }, quotes: [], patients: [], movements: [], payments: [], busy: false, onUnlock: noop, onLock: noop, onCharge: async () => undefined, onMovement: noop, onClose: noop };

describe('CashModule apertura', () => {
  it('opens the drawer before asking for the opening fund in the Mac app', async () => {
    const onPrepareDrawer = vi.fn(async () => {});
    const onOpen = vi.fn(async () => {});
    render(<CashModule {...base} onOpen={onOpen} onPrepareDrawer={onPrepareDrawer} />);
    fireEvent.click(screen.getByText('Apertura / Cierre'));
    expect(screen.queryByLabelText('Fondo MXN')).toBeNull();
    fireEvent.click(screen.getByText('Abrir cajón para contar fondo'));
    await waitFor(() => expect(screen.getByLabelText('Fondo MXN')).toBeInTheDocument());
    expect(onPrepareDrawer).toHaveBeenCalledWith('cash_opening');
    fireEvent.click(screen.getByText('Abrir caja'));
    expect(onOpen).toHaveBeenCalledWith('0', '0');
  });

  it('asks for the fund directly outside the Mac app', () => {
    render(<CashModule {...base} onOpen={noop} />);
    fireEvent.click(screen.getByText('Apertura / Cierre'));
    expect(screen.getByLabelText('Fondo MXN')).toBeInTheDocument();
  });
});

describe('CashModule por cobrar', () => {
  it('treats scheduled (in-worklist) quotes as chargeable, never paid or cancelled ones', () => {
    expect(isChargeableQuote('issued')).toBe(true);
    expect(isChargeableQuote('scheduled')).toBe(true);
    expect(isChargeableQuote('paid')).toBe(false);
    expect(isChargeableQuote('cancelled')).toBe(false);
  });

  it('lists a quote already sent to the worklist under POR COBRAR', () => {
    const open = { id: 'cash-1', status: 'open', opened_at: new Date().toISOString() } as never;
    const quotes = [
      { id: 'q-scheduled', patient_id: 'p1', status: 'scheduled', total_mxn: '500.00', created_at: '', lines: [{ name_snapshot: 'Tórax PA' }] },
      { id: 'q-paid', patient_id: 'p1', status: 'paid', total_mxn: '300.00', created_at: '', lines: [{ name_snapshot: 'Mano AP' }] },
    ] as never;
    render(<CashModule {...base} open={open} quotes={quotes} patients={[{ id: 'p1', first_name: 'Ana', last_name: 'Prueba' }] as never} onOpen={noop} />);
    expect(screen.getByText('Tórax PA')).toBeInTheDocument();
    expect(screen.queryByText('Mano AP')).toBeNull();
  });
});

describe('CashModule cobro sin errores del servidor', () => {
  const open = { id: 'cash-2', status: 'open', opened_at: new Date().toISOString(), physical_mxn: '0', physical_usd: '0' } as never;
  const quote = { id: 'q-1', patient_id: 'p1', status: 'scheduled', total_mxn: '1650.00', created_at: '', lines: [{ id: 'l-1', name_snapshot: 'Tórax PA', line_total_mxn: '1650.00' }] } as never;
  const earlier = { id: 'pay-0', cash_session_id: 'cash-1', quote_id: 'q-1', total_received_mxn: '250', applied_mxn: '250', change_mxn: '0', created_at: '', components: [] } as never;

  it('shows the real balance when part was paid in an earlier session', () => {
    render(<CashModule {...base} open={open} quotes={[quote]} payments={[]} quotePayments={[earlier]} onOpen={noop} />);
    fireEvent.click(screen.getByText('Cotización de mostrador'));
    expect(screen.getByTestId('pay-total').textContent).toMatch(/1,400\.00/);
  });

  it('never charges a card more than the balance', () => {
    const onCharge = vi.fn(async () => undefined);
    render(<CashModule {...base} open={open} quotes={[quote]} payments={[]} quotePayments={[earlier]} onOpen={noop} onCharge={onCharge} />);
    fireEvent.click(screen.getByText('Cotización de mostrador'));
    fireEvent.change(screen.getByLabelText('Efectivo recibido'), { target: { value: '1650' } });
    fireEvent.click(screen.getByRole('button', { name: /1,400\.00 con tarjeta/ }));
    expect(onCharge).toHaveBeenCalledWith({ quote, payment: { amount: '1400.00', currency: 'MXN', method: 'card' } });
  });

  it('sends 0 for an empty fund instead of an empty value', () => {
    const onOpen = vi.fn(async () => {});
    render(<CashModule {...base} onOpen={onOpen} />);
    fireEvent.click(screen.getByText('Apertura / Cierre'));
    fireEvent.change(screen.getByLabelText('Fondo USD'), { target: { value: '' } });
    fireEvent.click(screen.getByText('Abrir caja'));
    expect(onOpen).toHaveBeenCalledWith('0', '0');
  });
});

describe('CashModule estudios cancelados', () => {
  const open = { id: 'cash-3', status: 'open', opened_at: new Date().toISOString(), physical_mxn: '0', physical_usd: '0' } as never;

  it('charges only what is left after a cancelled study and marks it', () => {
    const quote = { id: 'q-2', status: 'scheduled', total_mxn: '1650.00', payable_mxn: '450.00', cancelled_line_ids: ['l-us'], created_at: '',
      lines: [{ id: 'l-dx', name_snapshot: 'Tórax PA' }, { id: 'l-us', name_snapshot: 'US Abdomen' }] } as never;
    render(<CashModule {...base} open={open} quotes={[quote]} onOpen={noop} />);
    fireEvent.click(screen.getByText('Cotización de mostrador'));
    expect(screen.getByTestId('pay-total').textContent).toMatch(/450\.00/);
    expect(screen.getAllByText(/US Abdomen \(cancelado\)/).length).toBeGreaterThan(0);
  });

  it('drops a quote whose studies were all cancelled from POR COBRAR', () => {
    const quote = { id: 'q-3', status: 'scheduled', total_mxn: '450.00', payable_mxn: '0.00', cancelled_line_ids: ['l-dx'], created_at: '',
      lines: [{ id: 'l-dx', name_snapshot: 'Tórax PA' }] } as never;
    render(<CashModule {...base} open={open} quotes={[quote]} onOpen={noop} />);
    expect(screen.getByText('No hay saldos pendientes.')).toBeInTheDocument();
  });
});
