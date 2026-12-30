import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InstitutionPortalPage } from './InstitutionPortalPage';

vi.mock('../portal/branding', () => {
  const brand = { clinic_name: 'Clínica', short_name: 'Clínica', privacy_url: '/privacidad' };
  return { FALLBACK_BRAND: brand, loadBrand: vi.fn().mockResolvedValue(brand) };
});

const user = { id: 'u1', institution_id: 'i1', role: 'coordinator', full_name: 'Ana', email: 'a@b.mx', is_active: true, has_password: true, invite_pending: false, created_at: '2026-12-30T00:00:00Z' };
const study = (id: string, description: string, report_signed: boolean) => ({
  id, study_instance_uid: `1.${id}`, study_date: '2026-12-30', description, modalities: ['DX'], patient_name: 'Juan López Ruiz',
  images_available: true, report_signed, sent_to: [],
});
let total = 1;
const requests: string[] = [];

beforeEach(() => {
  total = 1;
  requests.length = 0;
  window.history.replaceState(null, '', '/instituciones');
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    requests.push(url);
    const body = url.endsWith('/me') ? { user, institution_name: 'Mina', expires_at: '2026-12-31T00:00:00Z' }
      : url.endsWith('/physicians') ? []
        : {
          items: [{ id: 's1', study_date: '2026-12-30', patient_name: 'Juan López Ruiz', patient_mrn: 'A-1', images_available: true, reports_pending: 1, studies: [study('s1', 'Tórax PA', true), study('s2', 'Columna lumbar', false)] }],
          total, page: 1, page_size: 25, downloads_enabled: true, download_limit: 60,
        };
    return new Response(JSON.stringify(body), { status: 200 });
  }));
});
afterEach(() => vi.unstubAllGlobals());

describe('InstitutionPortalPage', () => {
  it('lists one entry per patient and day, with a .zip link that follows the chosen format', async () => {
    render(<InstitutionPortalPage />);
    const download = await screen.findByRole('link', { name: 'Descargar .zip de Juan López Ruiz' });
    expect(download.getAttribute('href')).toMatch(/\/institution-portal\/visits\/s1\/download\?format=jpg$/);
    expect(screen.getByText('Tórax PA')).toBeInTheDocument();
    expect(screen.getByText('Columna lumbar')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Imágenes en'), { target: { value: 'dicom' } });
    expect(download.getAttribute('href')).toMatch(/format=dicom$/);
  });

  it('downloads everybody listed with the same dates that filter the list', async () => {
    render(<InstitutionPortalPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Hoy' }));
    await waitFor(() => expect(requests.at(-1)).toMatch(/visits\?.*date_from=/));
    const href = (await screen.findByRole('link', { name: /Descargar todos/ })).getAttribute('href') ?? '';
    const asked = new URL(requests.at(-1) ?? '', 'http://x').searchParams;
    const given = new URL(href, 'http://x').searchParams;
    expect(given.get('date_from')).toBe(asked.get('date_from'));
    expect(given.get('date_to')).toBe(asked.get('date_to'));
    expect(given.has('page')).toBe(false);
  });

  it('asks for fewer days when the list is longer than one archive', async () => {
    total = 61;
    render(<InstitutionPortalPage />);
    expect(await screen.findByText(/elige menos días/)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Descargar todos/ })).toBeNull();
  });

  it('says why a download came back', async () => {
    window.history.replaceState(null, '', '/instituciones?aviso=busy');
    render(<InstitutionPortalPage />);
    expect(await screen.findByText(/otras descargas en curso/)).toBeInTheDocument();
    expect(location.search).toBe('');
  });
});
