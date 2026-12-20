import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({ list: vi.fn(), recent: vi.fn(), suggestions: vi.fn(), assign: vi.fn(), undo: vi.fn() }));
const ops = vi.hoisted(() => ({ patients: vi.fn() }));
vi.mock('../../api/unassignedStudies', async (importOriginal) => ({ ...(await importOriginal<object>()), unassignedStudiesApi: api }));
vi.mock('../../api/operations', () => ({ operationsApi: ops }));

import { UnassignedStudiesTray } from './UnassignedStudiesTray';

const study = (id: string, name: string) => ({
  id, study_instance_uid: `2.25.${id}`, source_patient_name: name, source_patient_identifier: '12345', accession_number: null,
  description: 'TORAX PA', study_date: '2026-12-19', study_time: '09:20:00', modalities: ['DX'], series_count: 1,
  instance_count: 2, viewer_available: true, received_at: '2026-12-19T16:20:00Z',
});
const javier = {
  patient_id: 'p1', mrn: 'MAJ230563', full_name: 'Javier Morales Astorga', birth_date: '1963-05-23', sex: 'male', phone: null,
  score: 100, reasons: ['Nombre igual', 'Tiene orden de DX ese día sin imágenes'],
  open_orders: [{ id: 'o1', accession_number: 'AP261219000017', modality: 'DX', description: 'RX Tórax', scheduled_at: '2026-12-19T16:00:00Z', status: 'scheduled' }],
};

describe('UnassignedStudiesTray', () => {
  beforeEach(() => {
    Object.values(api).forEach((fn) => fn.mockReset()); ops.patients.mockReset();
    api.list.mockResolvedValue({ items: [study('s1', 'MORALES^JAVIER'), study('s2', 'LOPEZ^ANA')], total: 2 });
    api.recent.mockResolvedValue([]);
    api.suggestions.mockResolvedValue([javier]);
    api.assign.mockResolvedValue({ study_id: 's1', patient_id: 'p1', order_id: 'o1', patient_name: 'Javier Morales Astorga', mrn: 'MAJ230563', audit_id: 'a1' });
    api.undo.mockResolvedValue({ study_id: 's1', patient_id: null, order_id: null, patient_name: null, mrn: null, audit_id: 'a2' });
  });

  it('shows what was typed and suggests the patient with the order picked by default', async () => {
    const onCount = vi.fn();
    render(<UnassignedStudiesTray onCountChange={onCount} />);
    expect(await screen.findByText('2 estudios por unir')).toBeTruthy();
    expect(onCount).toHaveBeenCalledWith(2);
    const card = await screen.findByText('Javier Morales Astorga');
    const suggestion = card.closest('article') as HTMLElement;
    expect(within(suggestion).getByText('Coincidencia alta')).toBeTruthy();
    expect((within(suggestion).getByRole('radio', { name: /AP261219000017/ }) as HTMLInputElement).checked).toBe(true);
    expect(api.suggestions).toHaveBeenCalledWith('s1');
  });

  it('joins to patient and order, moves to the next study and can undo', async () => {
    render(<UnassignedStudiesTray />);
    const card = await screen.findByText('Javier Morales Astorga');
    api.list.mockResolvedValue({ items: [study('s2', 'LOPEZ^ANA')], total: 1 });
    fireEvent.click(within(card.closest('article') as HTMLElement).getByRole('button', { name: 'Unir a este paciente' }));
    await screen.findByText('Estudio unido a Javier Morales Astorga (PatientID MAJ230563) y a su orden.');
    expect(api.assign).toHaveBeenCalledWith('s1', 'p1', 'o1');
    await waitFor(() => expect(api.suggestions).toHaveBeenLastCalledWith('s2'));

    api.list.mockResolvedValue({ items: [study('s1', 'MORALES^JAVIER'), study('s2', 'LOPEZ^ANA')], total: 2 });
    fireEvent.click(screen.getByRole('button', { name: 'Deshacer' }));
    await screen.findByText('Listo, se deshizo. El estudio regresó a la bandeja.');
    expect(api.undo).toHaveBeenCalledWith('s1');
    await waitFor(() => expect(api.suggestions).toHaveBeenLastCalledWith('s1'));
  });

  it('can join only to the record, without the order', async () => {
    render(<UnassignedStudiesTray />);
    const suggestion = (await screen.findByText('Javier Morales Astorga')).closest('article') as HTMLElement;
    fireEvent.click(within(suggestion).getByRole('radio', { name: /Solo al expediente/ }));
    fireEvent.click(within(suggestion).getByRole('button', { name: 'Unir a este paciente' }));
    await waitFor(() => expect(api.assign).toHaveBeenCalledWith('s1', 'p1', null));
  });

  it('searches any patient when no suggestion fits', async () => {
    api.suggestions.mockResolvedValue([]);
    ops.patients.mockResolvedValue([{ id: 'p9', mrn: 'LOA900101', first_name: 'Ana', last_name: 'López', birth_date: '1990-01-01', sex: 'female' }]);
    render(<UnassignedStudiesTray />);
    await screen.findByText(/No encontramos a nadie parecido/);
    fireEvent.change(screen.getByPlaceholderText('Nombre, apellido o PatientID'), { target: { value: 'lopez' } });
    const result = await screen.findByText('Ana López', {}, { timeout: 2000 });
    fireEvent.click(result.closest('button') as HTMLElement);
    await waitFor(() => expect(api.assign).toHaveBeenCalledWith('s1', 'p9', null));
  });

  it('shows the server message in Spanish when joining fails', async () => {
    api.assign.mockRejectedValue(new Error('Este estudio ya está unido a Ana López. Si fue un error, usa Deshacer primero.'));
    render(<UnassignedStudiesTray />);
    const suggestion = (await screen.findByText('Javier Morales Astorga')).closest('article') as HTMLElement;
    fireEvent.click(within(suggestion).getByRole('button', { name: 'Unir a este paciente' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/ya está unido a Ana López/);
  });

  it('lists recent joins with their own undo', async () => {
    api.recent.mockResolvedValue([{ event: { id: 'a1', action: 'assigned_to_patient', actor: 'recepcion1', created_at: '2026-12-19T17:00:00Z', patient_id: 'p1', order_id: null, reason: null }, study: study('s0', 'JAVIER M'), patient_name: 'Javier Morales Astorga', mrn: 'MAJ230563' }]);
    render(<UnassignedStudiesTray />);
    const row = (await screen.findByText('Unidos recientemente')).parentElement as HTMLElement;
    expect(within(row).getByText(/por recepcion1/)).toBeTruthy();
    fireEvent.click(within(row).getByRole('button', { name: 'Deshacer' }));
    await waitFor(() => expect(api.undo).toHaveBeenCalledWith('s0'));
  });

  it('says so when the tray is empty', async () => {
    api.list.mockResolvedValue({ items: [], total: 0 });
    render(<UnassignedStudiesTray />);
    expect(await screen.findByText(/No hay estudios sin orden/)).toBeTruthy();
  });
});
