import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({ getStudies: vi.fn(), getReportStatuses: vi.fn(), launchStudyViewer: vi.fn() }));
vi.mock('../../api/studies', async (importOriginal) => ({ ...(await importOriginal<object>()), ...api }));
const pdf = vi.hoisted(() => ({ printApiPdf: vi.fn() }));
vi.mock('../../lib/printPdf', async (importOriginal) => ({ ...(await importOriginal<object>()), ...pdf }));

import { ReceptionStudies } from './ReceptionStudies';

const study = (id: string, name: string, modality = 'US') => ({
  id, patientId: 'p-' + id, patientName: name, medicalRecordNumber: 'MRN' + id, studyInstanceUid: `2.25.${id}`,
  description: 'US ABDOMEN', modality, performedAt: '2026-12-21T16:00:00Z', status: 'completed', seriesCount: 1,
  instanceCount: 6, viewerAvailable: true,
});

describe('ReceptionStudies', () => {
  beforeEach(() => {
    Object.values(api).forEach((fn) => fn.mockReset());
    pdf.printApiPdf.mockReset();
    api.getStudies.mockResolvedValue({ items: [study('1', 'ANA LOPEZ'), study('2', 'JUAN PEREZ')], page: 1, pageSize: 30, total: 2, totalPages: 1 });
    api.getReportStatuses.mockResolvedValue({ '2.25.1': { status: 'final' }, '2.25.2': { status: 'draft' } });
    api.launchStudyViewer.mockResolvedValue({ viewerUrl: '/ohif/apollo-full?StudyInstanceUIDs=2.25.1&recepcion=1' });
    pdf.printApiPdf.mockResolvedValue(undefined);
  });

  it('prints only signed reports and never offers a draft', async () => {
    render(<ReceptionStudies />);
    const ana = (await screen.findByText('ANA LOPEZ')).closest('article') as HTMLElement;
    const juan = screen.getByText('JUAN PEREZ').closest('article') as HTMLElement;
    expect(within(ana).getByText('Reporte firmado')).toBeTruthy();
    expect(within(juan).getByText('Sin reporte firmado')).toBeTruthy();
    expect((within(juan).getByRole('button', { name: 'Imprimir reporte' }) as HTMLButtonElement).disabled).toBe(true);

    fireEvent.click(within(ana).getByRole('button', { name: 'Imprimir reporte' }));
    await waitFor(() => expect(pdf.printApiPdf).toHaveBeenCalledWith(
      '/api/v1/studies/by-study-uid/2.25.1/report.pdf?fit=auto', 'Este estudio aún no tiene reporte firmado.',
    ));
    expect(await screen.findByText(/Reporte de ANA LOPEZ listo/)).toBeTruthy();
  });

  it('opens the viewer the server hands back in a reception window', async () => {
    const win = { closed: false, location: { href: '' }, focus: vi.fn(), close: vi.fn() };
    const open = vi.spyOn(window, 'open').mockReturnValue(win as unknown as Window);
    render(<ReceptionStudies />);
    const ana = (await screen.findByText('ANA LOPEZ')).closest('article') as HTMLElement;
    fireEvent.click(within(ana).getByRole('button', { name: 'Ver imágenes' }));
    await waitFor(() => expect(win.location.href).toContain('recepcion=1'));
    expect(open).toHaveBeenCalledWith('', 'belstrel-visor-recepcion');
    expect(api.launchStudyViewer).toHaveBeenCalledWith('1');
    open.mockRestore();
  });

  it('filters by modality', async () => {
    render(<ReceptionStudies />);
    await screen.findByText('ANA LOPEZ');
    fireEvent.click(screen.getByRole('button', { name: 'US' }));
    await waitFor(() => expect(api.getStudies).toHaveBeenLastCalledWith(expect.objectContaining({ modality: 'US', page: 1 })));
  });
});
