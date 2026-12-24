import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DoctorPage, LIST_POLL_MS, reloginOnce } from './DoctorPage';
import { ApiError } from '../api/client';
import { getStudies, launchStudyViewer } from '../api/studies';
import { getFilmPrinterStatus } from '../api/filmPrint';

vi.mock('../api/studies', () => ({
  getStudies: vi.fn(),
  launchStudyViewer: vi.fn(),
  safeViewerUrl: (url?: string) => url,
}));

vi.mock('../api/filmPrint', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api/filmPrint')>()),
  getFilmPrinterStatus: vi.fn().mockResolvedValue({ enabled: false, reachable: false }),
  listStudyImages: vi.fn().mockResolvedValue([]),
}));

const mockedGetStudies = vi.mocked(getStudies);
const mockedLaunchViewer = vi.mocked(launchStudyViewer);

const STUDY = {
  id: 'study-1', patientId: 'patient-1', description: 'US mamario', modality: 'US', status: 'received' as const,
  patientName: 'Paciente, Prueba', viewerAvailable: true, instanceCount: 1, accessionNumber: 'ACC-1', studyInstanceUid: '1.2.3',
};
const OTHER = {
  ...STUDY, id: 'study-2', description: 'Tórax PA', modality: 'DX', patientName: 'Otro, Nombre', accessionNumber: 'ACC-2', studyInstanceUid: '1.2.4',
};

describe('DoctorPage (lista de estudios)', () => {
  beforeEach(() => {
    mockedGetStudies.mockResolvedValue({ items: [STUDY, OTHER], page: 1, pageSize: 200, total: 2, totalPages: 1 });
    mockedLaunchViewer.mockResolvedValue({ viewerUrl: '/ohif/apollo-full?StudyInstanceUIDs=1.2.3' });
  });

  it('lists studies and filters by the search box', async () => {
    render(<DoctorPage />);
    await screen.findByText('Paciente, Prueba');
    expect(screen.getByText('Otro, Nombre')).toBeInTheDocument();

    expect(screen.getByText('US mamario · ACC-1')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Buscar estudios'), { target: { value: 'tórax' } });
    expect(screen.queryByText('Paciente, Prueba')).not.toBeInTheDocument();
    expect(screen.getByText('Otro, Nombre')).toBeInTheDocument();
  });

  it('warns when the session expired instead of freezing the list', async () => {
    sessionStorage.setItem('belstrel-medico-relogin-at', String(Date.now())); // ya recargó hace poco: no recargar otra vez
    mockedGetStudies.mockReset();
    mockedGetStudies
      .mockResolvedValueOnce({ items: [STUDY], page: 1, pageSize: 200, total: 1, totalPages: 1 })
      .mockRejectedValue(new ApiError('Belstrel PACS session requires authentication.', 401));
    vi.useFakeTimers({ shouldAdvanceTime: true });
    render(<DoctorPage />);
    await screen.findByText('Paciente, Prueba');
    await vi.advanceTimersByTimeAsync(LIST_POLL_MS + 10);
    expect(await screen.findByText(/La sesión se cerró/)).toBeInTheDocument();
    expect(screen.getByText('Volver a entrar')).toBeInTheDocument();
    vi.useRealTimers();
    sessionStorage.clear();
  });

  it('reloginOnce reloads at most once a minute', () => {
    const store = new Map<string, string>();
    const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v); } };
    const reload = vi.fn();
    expect(reloginOnce(1_000_000, storage, reload)).toBe(true);
    expect(reloginOnce(1_030_000, storage, reload)).toBe(false);
    expect(reloginOnce(1_070_000, storage, reload)).toBe(true);
    expect(reload).toHaveBeenCalledTimes(2);
  });

  it('offers Entregar only for studies linked to a patient', async () => {
    mockedGetStudies.mockResolvedValue({ items: [STUDY, { ...OTHER, patientId: 'unreconciled' }], page: 1, pageSize: 200, total: 2, totalPages: 1 });
    render(<DoctorPage />);
    await screen.findByText('Paciente, Prueba');
    expect(screen.getByLabelText('Entregar US mamario al paciente')).toBeInTheDocument();
    expect(screen.queryByLabelText('Entregar Tórax PA al paciente')).not.toBeInTheDocument();
  });

  it('opens the apollo-full viewer in the shared viewer window (with apolloStudyId)', async () => {
    const fakeWin = { location: { href: '' }, close: vi.fn(), focus: vi.fn() } as unknown as Window;
    const openSpy = vi.spyOn(window, 'open').mockReturnValue(fakeWin);
    render(<DoctorPage />);
    const card = await screen.findByText('Paciente, Prueba');

    fireEvent.click(card.closest('button')!);
    expect(openSpy).toHaveBeenCalledWith('', 'belstrel-visor-study-1');
    expect(mockedLaunchViewer).toHaveBeenCalledWith('study-1');
    await waitFor(() =>
      expect((fakeWin as { location: { href: string } }).location.href).toContain('apolloStudyId=study-1')
    );
    openSpy.mockRestore();
  });

  it('shows "Placa" only for film modalities when film printing is enabled', async () => {
    vi.mocked(getFilmPrinterStatus).mockResolvedValue({ enabled: false, reachable: false });
    const { unmount } = render(<DoctorPage />);
    await screen.findByText('Paciente, Prueba');
    expect(screen.queryByRole('button', { name: /Imprimir placa de/ })).not.toBeInTheDocument();
    unmount();

    vi.mocked(getFilmPrinterStatus).mockResolvedValue({ enabled: true, reachable: true, status: 'NORMAL' });
    render(<DoctorPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Imprimir placa de Tórax PA' }));
    expect(screen.queryByRole('button', { name: 'Imprimir placa de US mamario' })).not.toBeInTheDocument();
    expect(await screen.findByRole('dialog', { name: 'Imprimir placa' })).toBeInTheDocument();
  });

  it('refreshes by itself and marks studies that just arrived', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      render(<DoctorPage />);
      await screen.findByText('Paciente, Prueba');
      const NEW = { ...STUDY, id: 'study-3', description: 'US abdomen', patientName: 'Nuevo, Paciente', studyInstanceUid: '1.2.5' };
      const GROWN = { ...STUDY, instanceCount: 7 };
      mockedGetStudies.mockResolvedValue({ items: [NEW, GROWN, OTHER], page: 1, pageSize: 100, total: 3, totalPages: 1 });
      await vi.advanceTimersByTimeAsync(LIST_POLL_MS + 50);
      expect(await screen.findByText('Nuevo, Paciente')).toBeInTheDocument();
      expect(screen.getByText('Nuevo')).toBeInTheDocument();
      expect(screen.getByText(/7 img · llegando/)).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });
});
