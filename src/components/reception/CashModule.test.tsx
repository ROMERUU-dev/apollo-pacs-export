import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { CashModule, isChargeableQuote } from './CashModule';

const noop = async () => {};
const base = { access: { unlocked: true, mode: 'oidc_reauthentication' as const }, quotes: [], patients: [], movements: [], payments: [], busy: false, onUnlock: noop, onLock: noop, onPay: noop, onMovement: noop, onClose: noop };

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
