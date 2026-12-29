import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({ patients: vi.fn(), updatePatientPhone: vi.fn(), referringPhysicians: vi.fn(), createPatient: vi.fn(), potentialDuplicates: vi.fn() }));
vi.mock('../../api/operations', () => ({ operationsApi: api }));

import { QuotePatientDialog } from './QuotePatientDialog';

const ana = { id: 'p1', mrn: 'RPP001', first_name: 'Ana', last_name: 'López', birth_date: '1990-01-01', sex: 'female' };

async function pick(patient: object) {
  api.patients.mockResolvedValue([patient]);
  const onSelect = vi.fn().mockResolvedValue(undefined);
  render(<QuotePatientDialog onClose={() => undefined} onSelect={onSelect} referringPhysicianId="" onReferringPhysicianChange={() => undefined} />);
  fireEvent.click(screen.getByRole('button', { name: /Paciente existente/ }));
  fireEvent.change(screen.getByPlaceholderText(/expediente o teléfono/), { target: { value: 'Ana' } });
  fireEvent.click(await screen.findByRole('button', { name: /Ana López/ }));
  return onSelect;
}

describe('patient without a phone', () => {
  beforeEach(() => { Object.values(api).forEach((fn) => fn.mockReset()); api.referringPhysicians.mockResolvedValue([]); });

  it('goes straight on when the record has a phone', async () => {
    const onSelect = await pick({ ...ana, phone: '6381234567' });
    await waitFor(() => expect(onSelect).toHaveBeenCalledTimes(1));
  });

  it('saves the phone in the record and goes on', async () => {
    const onSelect = await pick(ana);
    expect(onSelect).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByRole('button', { name: 'Guardar teléfono' }));
    expect(screen.getByText('Escribe el teléfono.')).toBeTruthy();
    api.updatePatientPhone.mockRejectedValueOnce(new Error('Ese teléfono es el de la clínica.')).mockResolvedValue({ ...ana, phone: '6381234567' });
    fireEvent.change(screen.getByRole('textbox', { name: 'Teléfono del paciente' }), { target: { value: '638 123 4567' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar teléfono' }));
    expect(await screen.findByText('Ese teléfono es el de la clínica.')).toBeTruthy();
    expect(onSelect).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Guardar teléfono' }));
    await waitFor(() => expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ id: 'p1', phone: '6381234567' })));
    expect(api.updatePatientPhone).toHaveBeenLastCalledWith('p1', '6381234567');
  });

  it('can go on without it', async () => {
    const onSelect = await pick(ana);
    fireEvent.click(await screen.findByRole('button', { name: 'Continuar sin teléfono' }));
    await waitFor(() => expect(onSelect).toHaveBeenCalledWith(ana));
    expect(api.updatePatientPhone).not.toHaveBeenCalled();
  });
});
