import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({
  patients: vi.fn(), orders: vi.fn(), catalog: vi.fn(), rates: vi.fn(), quotes: vi.fn(), catalogComponents: vi.fn(),
  createQuote: vi.fn(), scheduleQuote: vi.fn(), createOrder: vi.fn(), cashAccess: vi.fn(), patientsByIds: vi.fn(),
  referringPhysicians: vi.fn(), createReferringPhysician: vi.fn(), createPatient: vi.fn(),
}));
vi.mock('../api/operations', () => ({ operationsApi: api }));
vi.mock('../api/studies', () => ({ getStudies: vi.fn().mockResolvedValue({ items: [] }) }));
vi.mock('../api/unassignedStudies', () => ({ unassignedStudiesApi: { list: vi.fn().mockResolvedValue({ items: [], total: 3 }), recent: vi.fn().mockResolvedValue([]) }, typedName: (v: string) => v }));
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
    api.rates.mockResolvedValue([]); api.quotes.mockResolvedValue([]); api.catalogComponents.mockResolvedValue({});
    api.createQuote.mockResolvedValue({ id: 'q1' }); api.scheduleQuote.mockResolvedValue([{ id: 'o1' }]);
    api.referringPhysicians.mockResolvedValue([{ id: 'm1', full_name: 'Dr. Héctor Báez', kind: 'physician', phone: '6383835012', is_active: true }]);
  });

  it('sends the referring physician picked from the directory', async () => {
    const form = await openOrderForm();
    await waitFor(() => expect(form.querySelector('datalist option[value="Dr. Héctor Báez"]')).toBeTruthy());
    fireEvent.change(within(form).getByLabelText('Médico que refiere'), { target: { value: 'dr. hector baez' } });
    expect(within(form).getByText(/WhatsApp 6383835012/)).toBeTruthy();
    fireEvent.change(form.querySelector('input[name="scheduled_at"]') as HTMLInputElement, { target: { value: '2026-12-19T10:30' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Crear orden' }));
    await screen.findByText('Orden creada en Worklist. Ya se puede cobrar en Caja.');
    expect(api.scheduleQuote).toHaveBeenCalledWith('q1', expect.objectContaining({ referring_physician_id: 'm1' }));
  });

  it('adds a new referring physician on the spot and uses it', async () => {
    api.createReferringPhysician.mockResolvedValue({ id: 'm2', full_name: 'Dra. Nueva Pérez', kind: 'physician', phone: '6381112233', is_active: true });
    const form = await openOrderForm();
    await waitFor(() => expect(api.referringPhysicians).toHaveBeenCalled());
    fireEvent.change(within(form).getByLabelText('Médico que refiere'), { target: { value: 'Dra. Nueva Pérez' } });
    fireEvent.click(within(form).getByRole('button', { name: /Agregar «Dra. Nueva Pérez»/ }));
    fireEvent.change(within(form).getByLabelText('WhatsApp del médico'), { target: { value: '638 111 2233' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Guardar médico' }));
    await waitFor(() => expect(api.createReferringPhysician).toHaveBeenCalledWith({ full_name: 'Dra. Nueva Pérez', phone: '638 111 2233', email: null }));
    await within(form).findByText(/WhatsApp 6381112233/);
    fireEvent.change(form.querySelector('input[name="scheduled_at"]') as HTMLInputElement, { target: { value: '2026-12-19T10:30' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Crear orden' }));
    await screen.findByText('Orden creada en Worklist. Ya se puede cobrar en Caja.');
    expect(api.scheduleQuote).toHaveBeenCalledWith('q1', expect.objectContaining({ referring_physician_id: 'm2' }));
  });

  it('does not create the order while a typed physician is neither picked nor saved', async () => {
    const form = await openOrderForm();
    const field = within(form).getByLabelText('Médico que refiere') as HTMLInputElement;
    fireEvent.change(form.querySelector('input[name="scheduled_at"]') as HTMLInputElement, { target: { value: '2026-12-19T10:30' } });
    fireEvent.change(field, { target: { value: 'Dr. Desconocido' } });
    expect(field.validationMessage).toContain('Dr. Desconocido');
    fireEvent.click(within(form).getByRole('button', { name: 'Crear orden' }));
    expect(api.createQuote).not.toHaveBeenCalled();
    fireEvent.change(field, { target: { value: '' } });
    expect(field.validationMessage).toBe('');
  });

  it('the physician captured with the patient data reaches the order', async () => {
    api.createPatient.mockResolvedValue({ id: 'p9', mrn: 'RPP009', first_name: 'Juan', last_name: 'Gómez', birth_date: '1975-01-02', sex: 'male' });
    const order = await openOrderForm();
    const form = screen.getByRole('button', { name: 'Guardar paciente' }).closest('form') as HTMLFormElement;
    fireEvent.change(form.querySelector('input[name="first_name"]') as HTMLInputElement, { target: { value: 'Juan' } });
    fireEvent.change(form.querySelector('input[name="last_name"]') as HTMLInputElement, { target: { value: 'Gómez' } });
    fireEvent.change(form.querySelector('input[name="birth_date"]') as HTMLInputElement, { target: { value: '02011975' } });
    fireEvent.change(form.querySelector('select[name="sex"]') as HTMLSelectElement, { target: { value: 'male' } });
    // Added on the spot from the patient form: the order form has to learn about it.
    const added = { id: 'm2', full_name: 'Dra. Nueva Pérez', kind: 'physician', is_active: true };
    api.createReferringPhysician.mockImplementation(async () => { api.referringPhysicians.mockResolvedValue([added]); return added; });
    fireEvent.click(within(form).getByRole('button', { name: '＋ Médico nuevo' }));
    const name = within(form).getByLabelText('Nombre del médico nuevo');
    fireEvent.change(name, { target: { value: 'Dra. Nueva Pérez' } });
    fireEvent.keyDown(name, { key: 'Enter' });
    await waitFor(() => expect((within(order).getByLabelText('Médico que refiere') as HTMLInputElement).value).toBe('Dra. Nueva Pérez'));
    fireEvent.click(within(form).getByRole('button', { name: 'Guardar paciente' }));
    await screen.findByText('Paciente registrado. Ya está elegido en la orden.');
    fireEvent.change(order.querySelector('input[name="scheduled_at"]') as HTMLInputElement, { target: { value: '2026-12-19T10:30' } });
    fireEvent.click(within(order).getByRole('button', { name: 'Crear orden' }));
    await screen.findByText('Orden creada en Worklist. Ya se puede cobrar en Caja.');
    expect(api.scheduleQuote).toHaveBeenCalledWith('q1', expect.objectContaining({ referring_physician_id: 'm2' }));
  });

  it('creates a chargeable quote and schedules it on the worklist', async () => {
    const form = await openOrderForm();
    fireEvent.change(form.querySelector('input[name="scheduled_at"]') as HTMLInputElement, { target: { value: '2026-12-19T10:30' } });
    fireEvent.change(form.querySelector('input[name="scheduled_station_ae_title"]') as HTMLInputElement, { target: { value: ' NX_VAM2048 ' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Crear orden' }));
    await screen.findByText('Orden creada en Worklist. Ya se puede cobrar en Caja.');
    expect(api.createQuote).toHaveBeenCalledWith(['c1'], 'p1');
    expect(api.scheduleQuote).toHaveBeenCalledWith('q1', expect.objectContaining({ mode: 'scheduled', slot_minutes: 15, station_ae_title: 'NX_VAM2048', referring_physician_id: null }));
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
    api.patientsByIds.mockResolvedValue([{ id: 'p9', mrn: 'RPP009', first_name: 'Luis', last_name: 'Pérez', birth_date: '1980-01-01', sex: 'male' }]);
    render(<ReceptionPage />);
    await waitFor(() => expect(api.patientsByIds).toHaveBeenCalledWith(['p9']));
  });

  it('asks for names and components once, no matter how many quotes and studies there are', async () => {
    const many = Array.from({ length: 80 }, (_, index) => index);
    api.catalog.mockResolvedValue(many.map((n) => ({ ...study, id: `c${n}`, name: `Estudio ${n}` })));
    api.quotes.mockResolvedValue(many.map((n) => ({ id: `q${n}`, patient_id: `x${n}`, status: 'scheduled', total_mxn: '350', created_at: '2026-12-19', lines: [] })));
    api.patientsByIds.mockResolvedValue([]);
    api.catalogComponents.mockResolvedValue({ c0: [{ id: 'k1', catalog_item_id: 'c0', sequence: 0, procedure_definition: { id: 'd1', code: 'MG', name: 'Mastografía', modality: 'MG', is_active: true } }] });
    render(<ReceptionPage />);
    await screen.findByText(/compuesta · 1 procedimientos/);
    expect(api.patientsByIds).toHaveBeenCalledTimes(1);
    expect(api.patientsByIds.mock.calls[0][0]).toHaveLength(80);
    expect(api.catalogComponents).toHaveBeenCalledTimes(1);
  });

  it('still shows the catalog when names and components cannot be loaded', async () => {
    api.quotes.mockResolvedValue([{ id: 'q9', patient_id: 'p9', status: 'scheduled', total_mxn: '350', created_at: '2026-12-19', lines: [] }]);
    api.patientsByIds.mockRejectedValue(new Error('Demasiadas solicitudes'));
    api.catalogComponents.mockRejectedValue(new Error('Demasiadas solicitudes'));
    render(<ReceptionPage />);
    await screen.findByText('TÓRAX PA');
    expect(screen.queryByText('Demasiadas solicitudes')).toBeNull();
  });

  it('requires biological sex (only female or male) when registering a patient', async () => {
    render(<ReceptionPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Órdenes' }));
    fireEvent.click(screen.getByRole('button', { name: /Alta de paciente y orden/ }));
    const sex = screen.getByRole('combobox', { name: 'Sexo biológico' }) as HTMLSelectElement;
    expect(sex.required).toBe(true);
    expect(Array.from(sex.options).filter((option) => !option.disabled).map((option) => option.value)).toEqual(['female', 'male']);
  });

  async function fillNewPatient() {
    render(<ReceptionPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Órdenes' }));
    fireEvent.click(screen.getByRole('button', { name: /Alta de paciente y orden/ }));
    const form = screen.getByRole('button', { name: 'Guardar paciente' }).closest('form') as HTMLFormElement;
    fireEvent.change(form.querySelector('input[name="first_name"]') as HTMLInputElement, { target: { value: ' Juan  ' } });
    fireEvent.change(form.querySelector('input[name="last_name"]') as HTMLInputElement, { target: { value: 'Gómez' } });
    fireEvent.change(form.querySelector('input[name="birth_date"]') as HTMLInputElement, { target: { value: '02011975' } });
    fireEvent.change(form.querySelector('select[name="sex"]') as HTMLSelectElement, { target: { value: 'male' } });
    return form;
  }

  it('a new patient is picked in the order form right away, even if the list did not include it', async () => {
    api.createPatient.mockResolvedValue({ id: 'p9', mrn: 'RPP009', first_name: 'Juan', last_name: 'Gómez', birth_date: '1975-01-02', sex: 'male' });
    const form = await fillNewPatient();
    fireEvent.click(within(form).getByRole('button', { name: 'Guardar paciente' }));
    await screen.findByText('Paciente registrado. Ya está elegido en la orden.');
    expect(api.createPatient).toHaveBeenCalledWith(expect.objectContaining({ first_name: 'Juan', second_last_name: null, phone: null, allow_potential_duplicate: false }));
    const select = document.querySelector('select[name="patient_id"]') as HTMLSelectElement;
    expect(select.value).toBe('p9');
  });

  it('a possible duplicate shows the existing patients instead of failing and wiping the form', async () => {
    const existing = { id: 'p7', mrn: 'RPP007', first_name: 'Juan', last_name: 'Gómez', birth_date: '1975-01-02', sex: 'male' };
    const { ApiError } = await import('../api/client');
    api.createPatient.mockRejectedValueOnce(new ApiError('Encontramos pacientes que podrían corresponder a la misma persona.', 409, { detail: { code: 'potential_duplicate', message: 'x', candidates: [existing] } }));
    const form = await fillNewPatient();
    fireEvent.click(within(form).getByRole('button', { name: 'Guardar paciente' }));
    fireEvent.click(await within(form).findByRole('button', { name: /Usar existente/ }));
    expect((document.querySelector('select[name="patient_id"]') as HTMLSelectElement).value).toBe('p7');
    // The typed data stays in the form (it used to be wiped on any error).
    expect((form.querySelector('input[name="last_name"]') as HTMLInputElement).value).toBe('Gómez');
  });

  it('the duplicate warning can register a different person anyway', async () => {
    const existing = { id: 'p7', mrn: 'RPP007', first_name: 'Juan', last_name: 'Gómez', birth_date: '1975-01-02', sex: 'male' };
    const { ApiError } = await import('../api/client');
    api.createPatient
      .mockRejectedValueOnce(new ApiError('dup', 409, { detail: { code: 'potential_duplicate', candidates: [existing] } }))
      .mockResolvedValueOnce({ ...existing, id: 'p8', mrn: 'RPP008' });
    const form = await fillNewPatient();
    fireEvent.click(within(form).getByRole('button', { name: 'Guardar paciente' }));
    fireEvent.click(await within(form).findByRole('button', { name: 'Es otra persona, registrar' }));
    await screen.findByText('Paciente registrado. Ya está elegido en la orden.');
    expect(api.createPatient).toHaveBeenLastCalledWith(expect.objectContaining({ allow_potential_duplicate: true }));
    expect((document.querySelector('select[name="patient_id"]') as HTMLSelectElement).value).toBe('p8');
  });
});

describe('ReceptionPage unassigned studies tab', () => {
  beforeEach(() => {
    Object.values(api).forEach((fn) => fn.mockReset());
    api.catalogComponents.mockResolvedValue({});
    api.patients.mockResolvedValue([]); api.orders.mockResolvedValue([]); api.catalog.mockResolvedValue([]);
    api.rates.mockResolvedValue([]); api.quotes.mockResolvedValue([]);
  });

  it('shows how many studies wait to be joined on the Sin paciente tab', async () => {
    render(<ReceptionPage />);
    expect(await screen.findByLabelText('3 por unir')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Sin paciente/ }));
    expect(await screen.findByRole('heading', { name: 'Estudios sin paciente' })).toBeTruthy();
  });
});
