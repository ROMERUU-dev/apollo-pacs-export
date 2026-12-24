import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({ list: vi.fn(), recent: vi.fn(), suggestions: vi.fn(), search: vi.fn(), assign: vi.fn(), undo: vi.fn(), undoReassign: vi.fn() }));
vi.mock('../../api/unassignedStudies', async (importOriginal) => ({ ...(await importOriginal<object>()), unassignedStudiesApi: api }));

import { ApiError } from '../../api/client';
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
    Object.values(api).forEach((fn) => fn.mockReset());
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
    await screen.findByText(/unido a Javier Morales Astorga y a su orden AP261219000017/);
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
    fireEvent.click(within(suggestion).getByRole('radio', { name: /Solo a su expediente/ }));
    fireEvent.click(within(suggestion).getByRole('button', { name: 'Unir a este paciente' }));
    await waitFor(() => expect(api.assign).toHaveBeenCalledWith('s1', 'p1', null));
  });

  it('searches any patient when no suggestion fits', async () => {
    api.suggestions.mockResolvedValue([]);
    api.search.mockResolvedValue([{ patient_id: 'p9', mrn: 'LOA900101', full_name: 'Ana López', birth_date: '1990-01-01', sex: 'female', phone: '6381112233', score: 0, reasons: [],
      open_orders: [{ id: 'o9', accession_number: 'AP9', modality: 'DX', description: 'Mano', scheduled_at: null, status: 'scheduled' }] }]);
    render(<UnassignedStudiesTray />);
    await screen.findByText(/No encontramos a nadie parecido/);
    fireEvent.change(screen.getByPlaceholderText('Nombre y apellido, expediente o teléfono'), { target: { value: 'ana lopez' } });
    expect(screen.getByText('Buscando…')).toBeTruthy();
    const card = (await screen.findByText('Ana López', {}, { timeout: 2000 })).closest('article') as HTMLElement;
    expect(api.search).toHaveBeenCalledWith('s1', 'ana lopez', expect.anything());
    fireEvent.click(within(card).getByRole('button', { name: 'Unir a este paciente' }));
    // Desde la búsqueda siempre se confirma viendo edad, sexo y teléfono.
    const confirm = screen.getByRole('dialog', { name: 'Confirmar unión' });
    expect(within(confirm).getByText(/Mujer/)).toBeTruthy();
    expect(within(confirm).getByText(/orden AP9/)).toBeTruthy();
    expect(api.assign).not.toHaveBeenCalled();
    fireEvent.click(within(confirm).getByRole('button', { name: 'Sí, unir' }));
    await waitFor(() => expect(api.assign).toHaveBeenCalledWith('s1', 'p9', 'o9'));
  });

  it('shows the server message in Spanish when joining fails', async () => {
    api.assign.mockRejectedValue(new ApiError('Este estudio ya está unido a Ana López. Si fue un error, usa Deshacer primero.', 409));
    render(<UnassignedStudiesTray />);
    const suggestion = (await screen.findByText('Javier Morales Astorga')).closest('article') as HTMLElement;
    fireEvent.click(within(suggestion).getByRole('button', { name: 'Unir a este paciente' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/ya está unido a Ana López/);
  });

  it('lists recent joins with their own undo', async () => {
    api.recent.mockResolvedValue([{ event: { id: 'a1', action: 'assigned_to_patient', actor: 'recepcion1', created_at: '2026-12-19T17:00:00Z', patient_id: 'p1', order_id: null, reason: null }, study: study('s0', 'JAVIER M'), patient_name: 'Javier Morales Astorga', mrn: 'MAJ230563' }]);
    render(<UnassignedStudiesTray />);
    const row = (await screen.findByText('Unidos y corregidos en las últimas 48 horas')).parentElement as HTMLElement;
    expect(within(row).getByText(/por recepcion1/)).toBeTruthy();
    fireEvent.click(within(row).getByRole('button', { name: 'Deshacer' }));
    await waitFor(() => expect(api.undo).toHaveBeenCalledWith('s0'));
  });

  it('undoes a patient change from the recent list with its own endpoint', async () => {
    api.recent.mockResolvedValue([{ event: { id: 'a9', action: 'patient_reassigned', actor: 'recepcion2', created_at: '2026-12-21T17:00:00Z', patient_id: 'p2', order_id: null, reason: 'entró otra' }, study: study('s9', 'RIVERA^MARIA'), patient_name: 'Juana Pérez', mrn: 'MRN-JUANA' }]);
    api.undoReassign.mockResolvedValue({ study_id: 's9', patient_id: 'p1', order_id: 'o1', patient_name: 'María Rivera', mrn: 'MRN-MARIA', audit_id: 'a10', previous_patient_name: 'Juana Pérez', source_order_reopened: false, target_order_closed: false, revoked_share_count: 0, notes: [] });
    render(<UnassignedStudiesTray />);
    const row = (await screen.findByText('Unidos y corregidos en las últimas 48 horas')).parentElement as HTMLElement;
    expect(within(row).getByText('Cambio de paciente')).toBeTruthy();
    fireEvent.click(within(row).getByRole('button', { name: 'Deshacer' }));
    await waitFor(() => expect(api.undoReassign).toHaveBeenCalledWith('s9'));
    expect(api.undo).not.toHaveBeenCalled();
    expect(await screen.findByText(/regresó a María Rivera/)).toBeTruthy();
  });

  it('says so when the tray is empty', async () => {
    api.list.mockResolvedValue({ items: [], total: 0 });
    render(<UnassignedStudiesTray />);
    expect(await screen.findByText(/No hay estudios sin paciente/)).toBeTruthy();
  });

  it('asks to confirm when the match is not clearly the only one', async () => {
    api.suggestions.mockResolvedValue([{ ...javier, score: 40, reasons: ['Tiene orden de DX ese día sin imágenes', 'Solo coincide la orden, no el nombre'] }]);
    render(<UnassignedStudiesTray />);
    const card = (await screen.findByText('Coincidencia baja')).closest('article') as HTMLElement;
    fireEvent.click(within(card).getByRole('button', { name: 'Unir a este paciente' }));
    expect(api.assign).not.toHaveBeenCalled();
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('forgets the order picked for one study when moving to the next (no join to the wrong order)', async () => {
    render(<UnassignedStudiesTray />);
    let card = (await screen.findByText('Javier Morales Astorga')).closest('article') as HTMLElement;
    fireEvent.click(within(card).getByRole('radio', { name: /Solo a su expediente/ }));
    fireEvent.click(screen.getByText('LOPEZ ANA').closest('button') as HTMLElement);
    await waitFor(() => expect(api.suggestions).toHaveBeenLastCalledWith('s2'));
    card = (await screen.findByText('Javier Morales Astorga')).closest('article') as HTMLElement;
    expect((within(card).getByRole('radio', { name: /AP261219000017/ }) as HTMLInputElement).checked).toBe(true);
  });

  it('tells a load failure apart from an empty tray and lets you retry', async () => {
    api.list.mockRejectedValueOnce(new ApiError('Internal Server Error', 500));
    render(<UnassignedStudiesTray />);
    expect((await screen.findByRole('alert')).textContent).toMatch(/El servidor tuvo un problema al cargar la bandeja/);
    expect(screen.queryByText(/No hay estudios sin paciente/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByText('2 estudios por unir')).toBeTruthy();
  });

  it('reloads the tray after a conflict so a study joined by someone else disappears', async () => {
    api.assign.mockRejectedValue(new ApiError('Otra persona acaba de unir este estudio. Actualiza la bandeja.', 409));
    render(<UnassignedStudiesTray />);
    const card = (await screen.findByText('Javier Morales Astorga')).closest('article') as HTMLElement;
    api.list.mockResolvedValue({ items: [study('s2', 'LOPEZ^ANA')], total: 1 });
    fireEvent.click(within(card).getByRole('button', { name: 'Unir a este paciente' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/Otra persona/);
    expect(await screen.findByText('1 estudio por unir')).toBeTruthy();
  });

  it('uses the order checked at the moment of confirming, not when the box opened', async () => {
    api.suggestions.mockResolvedValue([{ ...javier, score: 40 }]);
    render(<UnassignedStudiesTray />);
    const card = (await screen.findByText('Coincidencia baja')).closest('article') as HTMLElement;
    fireEvent.click(within(card).getByRole('button', { name: 'Unir a este paciente' }));
    expect(within(card).getByText(/orden AP261219000017/)).toBeTruthy();
    fireEvent.click(within(card).getByRole('radio', { name: /Solo a su expediente/ }));
    expect(within(card).getByText(/Solo a su expediente, sin orden\. Revisa/)).toBeTruthy();
    fireEvent.click(within(card).getByRole('button', { name: 'Sí, unir' }));
    await waitFor(() => expect(api.assign).toHaveBeenCalledWith('s1', 'p1', null));
  });

  it('asks to confirm when another suggestion has the exact name', async () => {
    api.suggestions.mockResolvedValue([javier, { ...javier, patient_id: 'p2', mrn: 'MOJ1', full_name: 'Javier Morales', score: 60, reasons: ['Nombre igual'], open_orders: [] }]);
    render(<UnassignedStudiesTray />);
    const card = (await screen.findByText('Javier Morales Astorga')).closest('article') as HTMLElement;
    fireEvent.click(within(card).getByRole('button', { name: 'Unir a este paciente' }));
    expect(within(card).getByRole('dialog', { name: 'Confirmar unión' })).toBeTruthy();
    expect(api.assign).not.toHaveBeenCalled();
  });
});
