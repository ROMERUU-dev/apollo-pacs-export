import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { FilmPrintDialog } from './FilmPrintDialog';
import type { StudyImage } from '../../api/filmPrint';

const STUDY = {
  id: 'study-1', patientId: 'p-1', patientName: 'Paciente, Prueba', description: 'Tórax PA', modality: 'DX', status: 'received' as const,
  viewerAvailable: true, instanceCount: 3, seriesCount: 1, accessionNumber: 'AP1', studyInstanceUid: '1.2.3',
};
const image = (n: number): StudyImage => ({ seriesInstanceUid: '1.2.3.1', sopInstanceUid: `1.2.3.1.${n}`, instanceNumber: n, seriesDescription: 'PA', thumbnailUrl: `/t/${n}` });

describe('FilmPrintDialog', () => {
  it('sends the chosen images in order with layout and copies', async () => {
    const send = vi.fn().mockResolvedValue({ images: 2, filmSize: '10INX12IN', warnings: [] });
    render(<FilmPrintDialog study={STUDY} printer={{ enabled: true, reachable: true, status: 'NORMAL' }} onClose={vi.fn()}
      loadImages={vi.fn().mockResolvedValue([image(1), image(2), image(3)])} send={send} />);
    await screen.findAllByRole('button', { pressed: false });

    fireEvent.change(screen.getByLabelText('Acomodo'), { target: { value: '2x1' } });
    fireEvent.change(screen.getByLabelText('Copias'), { target: { value: '2' } });
    const thumbs = screen.getAllByRole('button', { pressed: false }).filter((button) => button.classList.contains('film-print-thumb'));
    fireEvent.click(thumbs[2]);
    fireEvent.click(thumbs[0]);
    fireEvent.click(screen.getByRole('button', { name: 'Imprimir placa' }));

    await waitFor(() => expect(send).toHaveBeenCalledWith('study-1', [{ sopInstanceUid: '1.2.3.1.3' }, { sopInstanceUid: '1.2.3.1.1' }], '2x1', 2));
    expect(await screen.findByRole('status')).toHaveTextContent('Placa enviada');
  });

  it('keeps one image in 1x1 by swapping the selection', async () => {
    const send = vi.fn().mockResolvedValue({ images: 1, filmSize: '10INX12IN', warnings: [] });
    render(<FilmPrintDialog study={STUDY} onClose={vi.fn()} loadImages={vi.fn().mockResolvedValue([image(1), image(2)])} send={send} />);
    await screen.findAllByRole('button', { pressed: false });
    const thumbs = () => screen.getAllByRole('button').filter((button) => button.classList.contains('film-print-thumb'));
    fireEvent.click(thumbs()[0]);
    fireEvent.click(thumbs()[1]);
    expect(thumbs().map((button) => button.getAttribute('aria-pressed'))).toEqual(['false', 'true']);
  });

  it('shows the printer error and the empty-tray warning', async () => {
    const send = vi.fn().mockRejectedValue(new Error('Film printer error (film_session).'));
    render(<FilmPrintDialog study={STUDY} printer={{ enabled: true, reachable: true, status: 'WARNING', statusInfo: 'SUPPLY EMPTY' }}
      onClose={vi.fn()} loadImages={vi.fn().mockResolvedValue([image(1)])} send={send} />);
    expect(screen.getByText(/película de 10x12/)).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Imprimir placa' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: 'Imprimir placa' }));
    expect(await screen.findByText('Film printer error (film_session).')).toBeInTheDocument();
  });
});
