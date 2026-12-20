import { describe, expect, it } from 'vitest';
import { cashSummary, catalogTotalMxn, paymentPreview } from './reception';

describe('Reception calculations', () => {
  it('totals MXN and USD catalog lines with the active rate', () => {
    expect(catalogTotalMxn([
      { id: '1', code: 'A', name: 'DX', amount: '500', currency: 'MXN', is_active: true },
      { id: '2', code: 'B', name: 'USD', amount: '10', currency: 'USD', is_active: true },
    ], 20)).toBe(700);
  });

  it('previews cash change only in MXN', () => {
    expect(paymentPreview(30, 500, 'USD', 'cash', 20)).toEqual({ receivedMxn: 600, changeMxn: 100 });
    expect(paymentPreview(600, 500, 'MXN', 'card')).toEqual({ receivedMxn: 600, changeMxn: 0 });
  });

  it('separates physical movement and card totals', () => {
    const result = cashSummary([
      { id: '1', cash_session_id: 's', kind: 'payment', currency: 'MXN', amount: '500', amount_mxn: '500', created_at: '' },
      { id: '2', cash_session_id: 's', kind: 'change', currency: 'MXN', amount: '-50', amount_mxn: '-50', created_at: '' },
    ], [{ id: 'p', cash_session_id: 's', quote_id: 'q', total_received_mxn: '300', applied_mxn: '300', change_mxn: '0', created_at: '', components: [{ method: 'card', currency: 'MXN', amount: '300', amount_mxn: '300' }] }]);
    expect(result).toEqual({ ingresos: 500, egresos: 50, tarjetas: 300 });
  });
});

describe('Caja guards', () => {
  it('caps a card payment at the balance, tolerating the USD rounding of the exact balance', async () => {
    const { cardOverpayLimit } = await import('./reception');
    expect(cardOverpayLimit(1400, 1400, 'MXN')).toBeUndefined();
    expect(cardOverpayLimit(1500, 1400, 'MXN')).toBe(1400);
    // 1400 / 18.5 = 75.675… → the cashier types 75.68 (worth 1400.08): allowed.
    expect(cardOverpayLimit(75.68, 1400, 'USD', 18.5)).toBeUndefined();
    expect(cardOverpayLimit(80, 1400, 'USD', 18.5)).toBe(75.68);
  });

  it('turns an empty fund into 0 instead of a value the API rejects', async () => {
    const { moneyOrZero } = await import('./reception');
    expect(moneyOrZero('')).toBe('0');
    expect(moneyOrZero(null)).toBe('0');
    expect(moneyOrZero(' 250.5 ')).toBe('250.5');
  });
});

import { cashMovementLabel, foldText, orderStatusLabel, patientListName } from './reception';

describe('textos que lee la persona', () => {
  it('busca sin acentos ni mayúsculas', () => {
    expect(foldText('LÓPEZ Núñez')).toBe('lopez nunez');
  });
  it('distingue pacientes con el mismo apellido', () => {
    expect(patientListName({ first_name: 'Ana', last_name: 'Aguilar', second_last_name: 'Morales' })).toBe('Aguilar Morales, Ana');
    expect(patientListName({ first_name: 'Ana', last_name: 'Aguilar', second_last_name: null })).toBe('Aguilar, Ana');
  });
  it('traduce estados y movimientos', () => {
    expect(orderStatusLabel('in_progress')).toBe('En proceso');
    expect(cashMovementLabel('withdrawal')).toBe('Egreso');
    expect(cashMovementLabel('otro')).toBe('otro');
  });
});

describe('devoluciones en Caja', () => {
  it('nombra la devolución en español', async () => {
    const { cashMovementLabel } = await import('./reception');
    expect(cashMovementLabel('refund')).toBe('Devolución');
  });
});
