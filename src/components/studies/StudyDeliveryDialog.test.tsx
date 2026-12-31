import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { operationsApi } from '../../api/operations';
import { qrMatrix } from './QrCode';
import { StudyDeliveryDialog } from './StudyDeliveryDialog';

vi.mock('../../api/operations', () => ({
  operationsApi: {
    deliveryOptions: vi.fn(), deliveries: vi.fn(), createShare: vi.fn(), updatePatientPhone: vi.fn(),
    deliverStudy: vi.fn(), revokeDeliveryConsent: vi.fn(),
    patientLinks: vi.fn(), closePatientLink: vi.fn(), closePatientLinks: vi.fn(),
  },
}));

const options = {
  patient_id: 'p1', phone: '6383809285', phone_masked: '•••• 9285', whatsapp_number: '526383809285',
  email_configured: false, whatsapp_configured: true, email_consented: false, whatsapp_consented: false,
  notice_version: '2026-07', auto_send_enabled: true, public_base_url: 'https://portal.belstrel.com.mx', patient_given_name: 'Sofía',
};
const share = { id: 's1', expires_at: '2026-12-24T18:00:00Z', redeem_url: '/portal?token=abc', public_url: 'https://portal.belstrel.com.mx/portal?token=abc' };

describe('StudyDeliveryDialog', () => {
  beforeEach(() => {
    vi.mocked(operationsApi.deliveryOptions).mockResolvedValue(options);
    vi.mocked(operationsApi.deliveries).mockResolvedValue([{ id: 'd1', study_id: 'st1', patient_id: 'p1', channel: 'whatsapp', provider: 'meta_cloud_api', destination_masked: '•••• 9285', status: 'provider_accepted', requested_by: 'report-signed', created_at: '2026-12-21T17:00:00Z' }]);
    vi.mocked(operationsApi.createShare).mockResolvedValue(share);
    vi.mocked(operationsApi.patientLinks).mockResolvedValue([]);
  });

  it('shows the patient phone, the automatic send and its history', async () => {
    render(<StudyDeliveryDialog studyId="st1" studyLabel="DX · Tórax" patientName="Ana Pérez" onClose={() => undefined} />);
    expect(await screen.findByText('+52 638 380 9285')).toBeInTheDocument();
    expect(screen.getByText(/en automático en cuanto el médico firme/)).toBeInTheDocument();
    expect(screen.getByText(/Automático al firmar/)).toBeInTheDocument();
  });

  it('opens the reception WhatsApp with the study link, not the API', async () => {
    const popup = { location: { href: '' }, opener: {}, close: vi.fn() };
    const open = vi.spyOn(window, 'open').mockReturnValue(popup as unknown as Window);
    render(<StudyDeliveryDialog studyId="st1" studyLabel="DX · Tórax" onClose={() => undefined} />);
    fireEvent.click(await screen.findByText('Abrir WhatsApp'));
    await waitFor(() => expect(popup.location.href).toContain('https://wa.me/526383809285?text='));
    expect(decodeURIComponent(popup.location.href)).toContain('https://portal.belstrel.com.mx/portal?token=abc');
    expect(decodeURIComponent(popup.location.href)).toContain('Los resultados de *Sofía*');
    expect(operationsApi.createShare).toHaveBeenCalledWith('st1', 'reception_whatsapp', '526383809285');
    expect(operationsApi.deliverStudy).not.toHaveBeenCalled();
    open.mockRestore();
  });

  it('from the doctor list: no phone editing, sends from this computer WhatsApp', async () => {
    render(<StudyDeliveryDialog desk="doctor" studyId="st1" studyLabel="DX · Tórax" onClose={() => undefined} />);
    expect(await screen.findByText('¿A qué número se manda?')).toBeInTheDocument();
    expect(screen.queryByText('Cambiar')).not.toBeInTheDocument();
    expect((screen.getByLabelText(/cambiarlo también en el expediente/) as HTMLInputElement).checked).toBe(false);
    fireEvent.click(screen.getByText('Ahora no'));
    expect(screen.getByText('Enviar por WhatsApp')).toBeInTheDocument();
    expect(screen.queryByText('Reenviar por WhatsApp de recepción')).not.toBeInTheDocument();
    expect(screen.getByText('QR del estudio')).toBeInTheDocument();
  });

  it('lets you change the number before opening WhatsApp and saves it to the patient', async () => {
    const popup = { location: { href: '' }, opener: {}, close: vi.fn() };
    const open = vi.spyOn(window, 'open').mockReturnValue(popup as unknown as Window);
    vi.mocked(operationsApi.updatePatientPhone).mockResolvedValue({} as never);
    render(<StudyDeliveryDialog studyId="st1" studyLabel="DX · Tórax" onClose={() => undefined} />);
    const form = await screen.findByRole('form', { name: 'Número para WhatsApp' });
    fireEvent.change(form.querySelector('input[name="phone"]')!, { target: { value: '6381112233' } });
    fireEvent.click(form.querySelector('input[name="save_phone"]')!);
    fireEvent.click(screen.getByText('Abrir WhatsApp'));
    await waitFor(() => expect(popup.location.href).toContain('https://wa.me/526381112233?text='));
    expect(operationsApi.updatePatientPhone).toHaveBeenCalledWith('p1', '6381112233');
    open.mockRestore();
  });

  it('a changed number is used once and not saved unless the box is checked', async () => {
    const popup = { location: { href: '' }, opener: {}, close: vi.fn() };
    const open = vi.spyOn(window, 'open').mockReturnValue(popup as unknown as Window);
    vi.mocked(operationsApi.updatePatientPhone).mockClear();
    render(<StudyDeliveryDialog desk="doctor" studyId="st1" studyLabel="DX · Tórax" onClose={() => undefined} />);
    const form = await screen.findByRole('form', { name: 'Número para WhatsApp' });
    fireEvent.change(form.querySelector('input[name="phone"]')!, { target: { value: '6381112233' } });
    fireEvent.click(screen.getByText('Abrir WhatsApp'));
    await waitFor(() => expect(popup.location.href).toContain('https://wa.me/526381112233?text='));
    expect(operationsApi.updatePatientPhone).not.toHaveBeenCalled();
    open.mockRestore();
  });

  it('sends to a physician at any number without touching the patient record', async () => {
    const popup = { location: { href: '' }, opener: {}, close: vi.fn() };
    const open = vi.spyOn(window, 'open').mockReturnValue(popup as unknown as Window);
    vi.mocked(operationsApi.updatePatientPhone).mockClear();
    vi.mocked(operationsApi.createShare).mockClear();
    render(<StudyDeliveryDialog desk="doctor" studyId="st1" studyLabel="DX · Tórax" patientName="Ana Pérez" onClose={() => undefined} />);
    fireEvent.click(await screen.findByText('Enviar a un médico'));
    const form = screen.getByRole('form', { name: 'Enviar a un médico' });
    fireEvent.change(screen.getByLabelText('Nombre del médico'), { target: { value: 'Báez' } });
    fireEvent.change(form.querySelector('input[name="phone"]')!, { target: { value: '6383835012' } });
    fireEvent.click(screen.getByText('Abrir WhatsApp'));
    await waitFor(() => expect(popup.location.href).toContain('https://wa.me/526383835012?text='));
    const text = decodeURIComponent(popup.location.href);
    expect(text).toContain('Dr(a). Báez');
    expect(text).toContain('el estudio de Sofía');
    expect(text).not.toContain('Pérez');
    expect(operationsApi.createShare).toHaveBeenCalledWith('st1', 'physician_whatsapp', '526383835012');
    expect(operationsApi.updatePatientPhone).not.toHaveBeenCalled();
    open.mockRestore();
  });

  it('shows a QR of the individual study link', async () => {
    render(<StudyDeliveryDialog studyId="st1" studyLabel="DX · Tórax" onClose={() => undefined} />);
    fireEvent.click(await screen.findByText('QR del estudio'));
    expect(await screen.findByRole('img', { name: /QR del estudio/ })).toBeInTheDocument();
    expect(operationsApi.createShare).toHaveBeenCalledWith('st1', 'qr');
    expect(screen.getByText(share.public_url)).toBeInTheDocument();
  });

  it('lists the active links and closes one only after confirming', async () => {
    const link = { created_at: '2026-12-21T17:00:00Z', expires_at: '2031-12-21T17:00:00Z', created_by: 'x', whole_history: true, to_physician: false, destinations: [] };
    vi.mocked(operationsApi.patientLinks).mockResolvedValueOnce([
      { ...link, id: 'l1', destinations: ['526383809285'] }, { ...link, id: 'l2', purpose: 'qr' },
    ]).mockResolvedValue([{ ...link, id: 'l2', purpose: 'qr' }]);
    vi.mocked(operationsApi.closePatientLink).mockResolvedValue(undefined as never);
    render(<StudyDeliveryDialog studyId="st1" studyLabel="DX · Tórax" onClose={() => undefined} />);
    expect(await screen.findByText('Enviado a +52 638 380 9285')).toBeInTheDocument();
    fireEvent.click(screen.getAllByText('Anular')[0]);
    expect(operationsApi.closePatientLink).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('Sí, anular'));
    expect(await screen.findByText('Enlace anulado. Ya no abre.')).toBeInTheDocument();
    expect(operationsApi.closePatientLink).toHaveBeenCalledWith('p1', 'l1');
    await waitFor(() => expect(screen.queryByText('Enviado a +52 638 380 9285')).not.toBeInTheDocument());
  });

  it('closes every link of the patient at once', async () => {
    const link = { created_at: '2026-12-21T17:00:00Z', expires_at: '2031-12-21T17:00:00Z', created_by: 'x', whole_history: true, to_physician: false, destinations: [] };
    vi.mocked(operationsApi.patientLinks).mockResolvedValueOnce([{ ...link, id: 'l1' }, { ...link, id: 'l2' }]).mockResolvedValue([]);
    vi.mocked(operationsApi.closePatientLinks).mockResolvedValue(undefined as never);
    render(<StudyDeliveryDialog studyId="st1" studyLabel="DX · Tórax" onClose={() => undefined} />);
    fireEvent.click(await screen.findByText('Anular todos'));
    fireEvent.click(screen.getByText('Sí, anular'));
    await waitFor(() => expect(operationsApi.closePatientLinks).toHaveBeenCalledWith('p1'));
    expect(await screen.findByText('Se anularon todos los enlaces.')).toBeInTheDocument();
  });

  it('saves a corrected US phone on the patient', async () => {
    vi.mocked(operationsApi.updatePatientPhone).mockResolvedValue({} as never);
    render(<StudyDeliveryDialog studyId="st1" studyLabel="DX · Tórax" onClose={() => undefined} />);
    fireEvent.click(await screen.findByText('Ahora no'));
    fireEvent.click(screen.getByText('Cambiar'));
    fireEvent.change(screen.getByLabelText('Clave de país'), { target: { value: 'US' } });
    fireEvent.change(screen.getByLabelText('Teléfono del paciente', { selector: 'input' }), { target: { value: '602 555 1234' } });
    fireEvent.click(screen.getByText('Guardar teléfono'));
    await waitFor(() => expect(operationsApi.updatePatientPhone).toHaveBeenCalledWith('p1', '+1 6025551234'));
  });
});

describe('qrMatrix', () => {
  it('encodes a portal link into a square matrix', () => {
    const matrix = qrMatrix('https://portal.belstrel.com.mx/portal?token=abc');
    expect(matrix.length).toBeGreaterThanOrEqual(21);
    expect(matrix.every((row) => row.length === matrix.length)).toBe(true);
    expect(matrix[0].slice(0, 7).every(Boolean)).toBe(true); // finder pattern
  });
});
