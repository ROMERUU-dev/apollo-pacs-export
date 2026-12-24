import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({ correctionForOrder: vi.fn(), search: vi.fn(), reassign: vi.fn(), undoReassign: vi.fn() }));
vi.mock('../../api/unassignedStudies', async (importOriginal) => ({ ...(await importOriginal<object>()), unassignedStudiesApi: api }));

import { ApiError } from '../../api/client';
import { WrongPatientPanel } from './WrongPatientPanel';

const info = {
  study_id: 's1', study_instance_uid: '2.25.1', description: 'TORAX PA', modalities: ['DX'], study_date: '2026-12-21', study_time: '09:20:00',
  instance_count: 2, received_at: '2026-12-21T16:20:00Z', header_patient_name: 'RIVERA MARIA',
  patient: { id: 'maria', mrn: 'MRN-MARIA', full_name: 'María Rivera', birth_date: '1980-01-02' },
  order: { id: 'o-maria', accession_number: 'AP1', modality: 'DX', description: 'RX Tórax', status: 'completed' },
  active_share_count: 0, signed_report: false, sent_to_eden_count: 0,
  warnings: ['Las imágenes traen grabado el nombre «RIVERA MARIA». Eso no cambia: el visor lo seguirá mostrando.'],
};
const juana = {
  patient_id: 'juana', mrn: 'MRN-JUANA', full_name: 'Juana Pérez', birth_date: '1990-03-04', sex: 'female', phone: '6381234567', score: 0, reasons: [],
  open_orders: [{ id: 'o-juana', accession_number: 'AP2', modality: 'DX', description: 'RX Tórax', scheduled_at: '2026-12-21T16:30:00Z', status: 'scheduled' }],
};
const mariaAsResult = { ...juana, patient_id: 'maria', full_name: 'María Rivera', open_orders: [] };

describe('WrongPatientPanel', () => {
  beforeEach(() => {
    Object.values(api).forEach((fn) => fn.mockReset());
    api.correctionForOrder.mockResolvedValue([info]);
    api.search.mockResolvedValue([mariaAsResult, juana]);
    api.reassign.mockResolvedValue({
      study_id: 's1', patient_id: 'juana', order_id: 'o-juana', patient_name: 'Juana Pérez', mrn: 'MRN-JUANA', audit_id: 'a1',
      previous_patient_name: 'María Rivera', source_order_reopened: true, target_order_closed: true, revoked_share_count: 0,
      notes: ['La orden AP1 de María Rivera regresó a la Worklist para hacerle su estudio.'],
    });
    api.undoReassign.mockResolvedValue({
      study_id: 's1', patient_id: 'maria', order_id: 'o-maria', patient_name: 'María Rivera', mrn: 'MRN-MARIA', audit_id: 'a2',
      previous_patient_name: 'Juana Pérez', source_order_reopened: false, target_order_closed: false, revoked_share_count: 0, notes: [],
    });
  });

  it('moves the study to the person who was really scanned, with her order and a reason, and can undo', async () => {
    const onSaved = vi.fn().mockResolvedValue(undefined);
    render(<WrongPatientPanel orderId="o-maria" onSaved={onSaved} />);
    expect(await screen.findByText(/RIVERA MARIA/)).toBeTruthy();
    fireEvent.change(screen.getByPlaceholderText('Nombre y apellido, expediente o teléfono'), { target: { value: 'juana' } });
    const pick = await screen.findByRole('button', { name: 'Es esta persona' });
    // The current patient is not offered as "the right one".
    expect(screen.getAllByRole('button', { name: 'Es esta persona' })).toHaveLength(1);
    fireEvent.click(pick);
    expect((screen.getByRole('radio', { name: /AP2/ }) as HTMLInputElement).checked).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Sí, pasar a Juana Pérez' }));
    expect(await screen.findByText(/al menos 3 letras/)).toBeTruthy();
    expect(api.reassign).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText('¿Qué pasó?'), { target: { value: 'Llamamos a María y entró Juana' } });
    fireEvent.click(screen.getByRole('button', { name: 'Sí, pasar a Juana Pérez' }));
    expect(await screen.findByText(/el estudio ahora es de Juana Pérez/)).toBeTruthy();
    expect(screen.getByText(/regresó a la Worklist/)).toBeTruthy();
    expect(api.reassign).toHaveBeenCalledWith('s1', 'juana', 'o-juana', 'Llamamos a María y entró Juana');
    expect(onSaved).toHaveBeenCalledWith('Estudio pasado a Juana Pérez.');

    api.correctionForOrder.mockResolvedValue([info]);
    fireEvent.click(screen.getByRole('button', { name: 'Deshacer' }));
    expect(await screen.findByText(/el estudio regresó a María Rivera/)).toBeTruthy();
    expect(api.undoReassign).toHaveBeenCalledWith('s1');
  });

  it('can move without an order and shows the server refusal in Spanish', async () => {
    api.reassign.mockRejectedValue(new ApiError('Esa orden ya tiene imágenes de otro estudio; elige otra o mueve sin orden.', 409));
    render(<WrongPatientPanel orderId="o-maria" onSaved={vi.fn()} />);
    await screen.findByText(/RIVERA MARIA/);
    fireEvent.change(screen.getByPlaceholderText('Nombre y apellido, expediente o teléfono'), { target: { value: 'juana' } });
    fireEvent.click(await screen.findByRole('button', { name: 'Es esta persona' }));
    fireEvent.click(screen.getByRole('radio', { name: /Sin orden/ }));
    fireEvent.change(screen.getByLabelText('¿Qué pasó?'), { target: { value: 'entró otra' } });
    fireEvent.click(screen.getByRole('button', { name: 'Sí, pasar a Juana Pérez' }));
    await waitFor(() => expect(api.reassign).toHaveBeenCalledWith('s1', 'juana', null, 'entró otra'));
    expect(await screen.findByText(/ya tiene imágenes de otro estudio/)).toBeTruthy();
  });

  it('says so when the order has no images', async () => {
    api.correctionForOrder.mockResolvedValue([]);
    render(<WrongPatientPanel orderId="o-x" onSaved={vi.fn()} />);
    expect(await screen.findByText(/Esta orden no tiene imágenes/)).toBeTruthy();
  });
});
