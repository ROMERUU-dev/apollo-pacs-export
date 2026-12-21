import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { operationsApi } from '../../api/operations';
import { qrMatrix } from './QrCode';
import { StudyDeliveryDialog } from './StudyDeliveryDialog';

vi.mock('../../api/operations', () => ({
  operationsApi: {
    deliveryOptions: vi.fn(), deliveries: vi.fn(), createShare: vi.fn(), updatePatientPhone: vi.fn(),
    deliverStudy: vi.fn(), revokeDeliveryConsent: vi.fn(),
  },
}));

const options = {
  patient_id: 'p1', phone: '6383809285', phone_masked: '•••• 9285', whatsapp_number: '526383809285',
  email_configured: false, whatsapp_configured: true, email_consented: false, whatsapp_consented: false,
  notice_version: '2026-07', auto_send_enabled: true, public_base_url: 'https://portal.belstrel.com.mx',
};
const share = { id: 's1', expires_at: '2026-12-24T18:00:00Z', redeem_url: '/portal?token=abc', public_url: 'https://portal.belstrel.com.mx/portal?token=abc' };

describe('StudyDeliveryDialog', () => {
  beforeEach(() => {
    vi.mocked(operationsApi.deliveryOptions).mockResolvedValue(options);
    vi.mocked(operationsApi.deliveries).mockResolvedValue([{ id: 'd1', study_id: 'st1', patient_id: 'p1', channel: 'whatsapp', provider: 'meta_cloud_api', destination_masked: '•••• 9285', status: 'provider_accepted', requested_by: 'report-signed', created_at: '2026-12-21T17:00:00Z' }]);
    vi.mocked(operationsApi.createShare).mockResolvedValue(share);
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
    fireEvent.click(await screen.findByText('Reenviar por WhatsApp de recepción'));
    await waitFor(() => expect(popup.location.href).toContain('https://wa.me/526383809285?text='));
    expect(decodeURIComponent(popup.location.href)).toContain('https://portal.belstrel.com.mx/portal?token=abc');
    expect(operationsApi.createShare).toHaveBeenCalledWith('st1', 'reception_whatsapp');
    expect(operationsApi.deliverStudy).not.toHaveBeenCalled();
    open.mockRestore();
  });

  it('from the doctor list: no phone editing, sends from this computer WhatsApp', async () => {
    render(<StudyDeliveryDialog desk="doctor" studyId="st1" studyLabel="DX · Tórax" onClose={() => undefined} />);
    expect(await screen.findByText('Enviar por WhatsApp')).toBeInTheDocument();
    expect(screen.queryByText('Cambiar')).not.toBeInTheDocument();
    expect(screen.queryByText('Reenviar por WhatsApp de recepción')).not.toBeInTheDocument();
    expect(screen.getByText('QR del estudio')).toBeInTheDocument();
  });

  it('shows a QR of the individual study link', async () => {
    render(<StudyDeliveryDialog studyId="st1" studyLabel="DX · Tórax" onClose={() => undefined} />);
    fireEvent.click(await screen.findByText('QR del estudio'));
    expect(await screen.findByRole('img', { name: /QR del estudio/ })).toBeInTheDocument();
    expect(operationsApi.createShare).toHaveBeenCalledWith('st1', 'qr');
    expect(screen.getByText(share.public_url)).toBeInTheDocument();
  });

  it('saves a corrected US phone on the patient', async () => {
    vi.mocked(operationsApi.updatePatientPhone).mockResolvedValue({} as never);
    render(<StudyDeliveryDialog studyId="st1" studyLabel="DX · Tórax" onClose={() => undefined} />);
    fireEvent.click(await screen.findByText('Cambiar'));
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
