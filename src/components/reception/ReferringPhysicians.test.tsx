import { useState } from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({
  referringPhysicians: vi.fn(), inactiveReferringPhysicians: vi.fn(), createReferringPhysician: vi.fn(),
  updateReferringPhysician: vi.fn(), deactivateReferringPhysician: vi.fn(), patients: vi.fn(),
}));
vi.mock('../../api/operations', () => ({ operationsApi: api }));

import { QuotePatientDialog } from './QuotePatientDialog';
import { ReferringPhysiciansDirectory } from './ReferringPhysiciansDirectory';

const baez = { id: 'm1', full_name: 'Dr. Héctor Báez', kind: 'physician', specialty: 'Traumatología', phone: '6383835012', email: null, notes: 'Hospital', is_active: true };
const issste = { id: 'm2', full_name: 'ISSSTESON Puerto Peñasco', kind: 'institution', specialty: null, phone: null, email: null, notes: null, is_active: true };
const gone = { id: 'm3', full_name: 'Dra. Baja Ruiz', kind: 'physician', specialty: null, phone: null, email: null, notes: null, is_active: false };

beforeEach(() => {
  Object.values(api).forEach((fn) => fn.mockReset());
  api.referringPhysicians.mockResolvedValue([baez, issste]); api.inactiveReferringPhysicians.mockResolvedValue([gone]);
  api.updateReferringPhysician.mockResolvedValue(baez); api.deactivateReferringPhysician.mockResolvedValue(undefined);
});

describe('ReferringPhysiciansDirectory', () => {
  it('lists active physicians, searches without accents and shows inactive ones on demand', async () => {
    render(<ReferringPhysiciansDirectory />);
    expect(await screen.findByText('Dr. Héctor Báez')).toBeTruthy();
    expect(screen.getByText('2 activos · 1 dados de baja')).toBeTruthy();
    expect(screen.queryByText('Dra. Baja Ruiz')).toBeNull();
    fireEvent.change(screen.getByLabelText('Buscar médico referente'), { target: { value: 'baez hector' } });
    expect(screen.queryByText('ISSSTESON Puerto Peñasco')).toBeNull();
    fireEvent.change(screen.getByLabelText('Buscar médico referente'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('checkbox'));
    expect(screen.getByText('Dra. Baja Ruiz')).toBeTruthy();
  });

  it('edits one field and keeps the rest, because the API replaces the whole record', async () => {
    render(<ReferringPhysiciansDirectory />);
    fireEvent.click(await screen.findByRole('button', { name: 'Editar Dr. Héctor Báez' }));
    fireEvent.change(screen.getByLabelText('WhatsApp'), { target: { value: '638 111 2233' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    expect(await screen.findByText('Datos del médico actualizados.')).toBeTruthy();
    expect(api.updateReferringPhysician).toHaveBeenCalledWith('m1', {
      full_name: 'Dr. Héctor Báez', kind: 'physician', specialty: 'Traumatología', phone: '638 111 2233', email: null, notes: 'Hospital', is_active: true,
    });
  });

  it('rejects a short phone and a name already in the list', async () => {
    render(<ReferringPhysiciansDirectory />);
    await screen.findByText('Dr. Héctor Báez');
    fireEvent.click(screen.getByRole('button', { name: 'Médico nuevo' }));
    fireEvent.change(screen.getByLabelText('Nombre completo'), { target: { value: 'dra. baja ruiz' } });
    fireEvent.change(screen.getByLabelText('WhatsApp'), { target: { value: '123' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    expect(screen.getByText(/debe tener 10 dígitos/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText('WhatsApp'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    expect(screen.getByText(/ya está en la lista \(dado de baja/)).toBeTruthy();
    expect(api.createReferringPhysician).not.toHaveBeenCalled();
  });

  it('asks before deactivating and can reactivate', async () => {
    render(<ReferringPhysiciansDirectory />);
    fireEvent.click(await screen.findByRole('button', { name: 'Editar ISSSTESON Puerto Peñasco' }));
    fireEvent.click(screen.getByRole('button', { name: 'Dar de baja' }));
    expect(api.deactivateReferringPhysician).not.toHaveBeenCalled();
    expect(screen.getByText(/dejarán de llegar al portal/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Sí, dar de baja' }));
    await waitFor(() => expect(api.deactivateReferringPhysician).toHaveBeenCalledWith('m2'));
    await screen.findByText('Médico dado de baja.');
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: 'Editar Dra. Baja Ruiz' }));
    fireEvent.click(screen.getByRole('button', { name: 'Reactivar' }));
    await waitFor(() => expect(api.updateReferringPhysician).toHaveBeenCalledWith('m3', expect.objectContaining({ full_name: 'Dra. Baja Ruiz', is_active: true })));
  });
});

describe('QuotePatientDialog referring physician', () => {
  const ana = { id: 'p1', mrn: 'RPP001', first_name: 'Ana', last_name: 'López', birth_date: '1990-01-01', sex: 'female', phone: '6381234567' };
  function Host({ onSelect, text = '' }: { onSelect: (physician: string) => void; text?: string }) {
    const [id, setId] = useState('');
    return <QuotePatientDialog onClose={() => undefined} onSelect={async () => onSelect(id)} referringPhysicianId={id} onReferringPhysicianChange={setId} referringPhysicianText={text} />;
  }

  it('offers the field while registering a new patient', async () => {
    render(<Host onSelect={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /Nuevo paciente/ }));
    const form = screen.getByRole('button', { name: 'Registrar y continuar' }).closest('form') as HTMLFormElement;
    expect(within(form).getByLabelText('Médico que refiere')).toBeTruthy();
    expect(within(form).getByRole('button', { name: 'Médico nuevo' })).toBeTruthy();
  });

  it('does not quote an existing patient while the typed physician is unsaved', async () => {
    api.patients.mockResolvedValue([ana]);
    const onSelect = vi.fn();
    render(<Host onSelect={onSelect} text="Dr. Pendiente" />);
    fireEvent.click(screen.getByRole('button', { name: /Paciente existente/ }));
    fireEvent.change(screen.getByPlaceholderText(/expediente o teléfono/), { target: { value: 'Ana' } });
    fireEvent.click(await screen.findByRole('button', { name: /Ana López/ }));
    expect(await screen.findByText(/«Dr. Pendiente» no está guardado/)).toBeTruthy();
    expect(onSelect).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText('Médico que refiere'), { target: { value: 'Dr. Héctor Báez' } });
    fireEvent.click(screen.getByRole('button', { name: /Ana López/ }));
    await waitFor(() => expect(onSelect).toHaveBeenCalledWith('m1'));
  });

  it('asks for the patient first and keeps the physician behind a button', async () => {
    api.patients.mockResolvedValue([ana]);
    const onSelect = vi.fn();
    render(<Host onSelect={onSelect} />);
    fireEvent.click(screen.getByRole('button', { name: /Paciente existente/ }));
    expect(screen.queryByLabelText('Médico que refiere')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Agregar médico' }));
    await waitFor(() => expect(document.querySelectorAll('datalist option').length).toBe(2));
    fireEvent.change(screen.getByLabelText('Médico que refiere'), { target: { value: 'Dr. Héctor Báez' } });
    fireEvent.click(screen.getByRole('button', { name: 'Listo' }));
    expect(screen.getByText('Dr. Héctor Báez')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Quitar' }));
    expect(screen.getByRole('button', { name: 'Agregar médico' })).toBeTruthy();
    fireEvent.change(screen.getByPlaceholderText(/expediente o teléfono/), { target: { value: 'Ana' } });
    fireEvent.click(await screen.findByRole('button', { name: /Ana López/ }));
    await waitFor(() => expect(onSelect).toHaveBeenCalledWith(''));
  });
});
