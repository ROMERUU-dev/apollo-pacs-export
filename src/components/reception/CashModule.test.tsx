import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { CashModule } from './CashModule';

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
