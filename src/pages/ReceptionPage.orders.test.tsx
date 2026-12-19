import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({
  patients: vi.fn(), orders: vi.fn(), catalog: vi.fn(), rates: vi.fn(), quotes: vi.fn(), catalogDetail: vi.fn(),
  createQuote: vi.fn(), scheduleQuote: vi.fn(), createOrder: vi.fn(), cashAccess: vi.fn(), patientById: vi.fn(),
}));
vi.mock('../api/operations', () => ({ operationsApi: api }));
vi.mock('../api/studies', () => ({ getStudies: vi.fn().mockResolvedValue({ items: [] }) }));
vi.mock('../hooks/useOperationalWorklist', () => ({ useOperationalWorklist: () => ({ refresh: vi.fn().mockResolvedValue(undefined), rows: [], loading: false }) }));
vi.mock('../components/worklist', () => ({ OperationalWorklistTable: () => null }));
vi.mock('../platform/desktop', () => ({
  DeviceSettingsPanel: () => null, DeviceStatusPanel: () => null, openCashDrawerFor: vi.fn(),
  useDesktopPlatform: () => ({ bridge: undefined, status: undefined }),
}));

import { ReceptionPage } from './ReceptionPage';

const patient = { id: 'p1', mrn: 'RPP001', first_name: 'Ana', last_name: 'López', birth_date: '1990-01-01', sex: 'female' };
const study = { id: 'c1', code: 'EDEN-DX-1', name: 'Tórax PA', modality: 'DX', amount: '350', currency: 'MXN', is_active: true };

async function openOrderForm() {
  render(<ReceptionPage />);
  fireEvent.click(await screen.findByRole('button', { name: 'Órdenes' }));
  fireEvent.click(screen.getByRole('button', { name: /Alta de paciente y orden/ }));
  const form = screen.getByRole('button', { name: 'Crear orden' }).closest('form') as HTMLFormElement;
  await waitFor(() => expect(within(form).getByRole('option', { name: /Tórax PA/ })).toBeTruthy());
  fireEvent.change(within(form).getByRole('combobox', { name: 'Estudio' }), { target: { value: 'c1' } });
  fireEvent.change(form.querySelector('select[name="patient_id"]') as HTMLSelectElement, { target: { value: 'p1' } });
  return form;
}

describe('ReceptionPage direct orders', () => {
  beforeEach(() => {
    Object.values(api).forEach((fn) => fn.mockReset());
    api.patients.mockResolvedValue([patient]); api.orders.mockResolvedValue([]); api.catalog.mockResolvedValue([study]);
    api.rates.mockResolvedValue([]); api.quotes.mockResolvedValue([]); api.catalogDetail.mockResolvedValue({ ...study, components: [] });
    api.createQuote.mockResolvedValue({ id: 'q1' }); api.scheduleQuote.mockResolvedValue([{ id: 'o1' }]);
  });

  it('creates a chargeable quote and schedules it on the worklist', async () => {
    const form = await openOrderForm();
    fireEvent.change(form.querySelector('input[name="scheduled_at"]') as HTMLInputElement, { target: { value: '2026-12-19T10:30' } });
    fireEvent.change(form.querySelector('input[name="scheduled_station_ae_title"]') as HTMLInputElement, { target: { value: ' NX_VAM2048 ' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Crear orden' }));
    await screen.findByText('Orden creada en Worklist. Ya se puede cobrar en Caja.');
    expect(api.createQuote).toHaveBeenCalledWith(['c1'], 'p1');
    expect(api.scheduleQuote).toHaveBeenCalledWith('q1', expect.objectContaining({ mode: 'scheduled', slot_minutes: 15, station_ae_title: 'NX_VAM2048' }));
    expect(api.createOrder).not.toHaveBeenCalled();
  });

  it('only creates the quote when the worklist toggle is off', async () => {
    const form = await openOrderForm();
    fireEvent.click(within(form).getByRole('checkbox'));
    fireEvent.click(within(form).getByRole('button', { name: 'Crear orden' }));
    await screen.findByText('Cotización creada. Ya se puede cobrar en Caja.');
    expect(api.createQuote).toHaveBeenCalledWith(['c1'], 'p1');
    expect(api.scheduleQuote).not.toHaveBeenCalled();
  });

  it('loads patients of pending quotes that are outside the first page', async () => {
    api.quotes.mockResolvedValue([{ id: 'q9', patient_id: 'p9', status: 'scheduled', total_mxn: '350', created_at: '2026-12-19', lines: [] }]);
    api.patientById.mockResolvedValue({ id: 'p9', mrn: 'RPP009', first_name: 'Luis', last_name: 'Pérez', birth_date: '1980-01-01', sex: 'male' });
    render(<ReceptionPage />);
    await waitFor(() => expect(api.patientById).toHaveBeenCalledWith('p9'));
    expect(api.patientById).not.toHaveBeenCalledWith('p1');
  });
});
