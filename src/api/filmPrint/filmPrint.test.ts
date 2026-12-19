import { describe, expect, it, vi } from 'vitest';
import { filmPrinterWarning, listStudyImages } from './filmPrint';

describe('listStudyImages', () => {
  it('reads QIDO instances, orders them and builds rendered thumbnails', async () => {
    const fetcher = vi.fn().mockResolvedValue({
      ok: true, status: 200,
      json: async () => [
        { '0020000E': { Value: ['1.2.3.2'] }, '00080018': { Value: ['1.2.3.2.1'] }, '00200013': { Value: [1] }, '00200011': { Value: [2] }, '0008103E': { Value: ['Lateral'] } },
        { '0020000E': { Value: ['1.2.3.1'] }, '00080018': { Value: ['1.2.3.1.2'] }, '00200013': { Value: [2] }, '00200011': { Value: [1] } },
        { '0020000E': { Value: ['1.2.3.1'] }, '00080018': { Value: ['1.2.3.1.1'] }, '00200013': { Value: [1] }, '00200011': { Value: [1] } },
        { '00080018': { Value: ['sin-serie'] } },
      ],
    });
    const images = await listStudyImages('1.2.3', fetcher as unknown as typeof fetch);
    expect(fetcher.mock.calls[0][0]).toContain('/dicom-web/studies/1.2.3/instances');
    expect(images.map((image) => image.sopInstanceUid)).toEqual(['1.2.3.1.1', '1.2.3.1.2', '1.2.3.2.1']);
    expect(images[2].seriesDescription).toBe('Lateral');
    expect(images[0].thumbnailUrl).toBe('/dicom-web/studies/1.2.3/series/1.2.3.1/instances/1.2.3.1.1/rendered?viewport=192,192');
  });

  it('fails with the HTTP status when DICOMweb refuses', async () => {
    const fetcher = vi.fn().mockResolvedValue({ ok: false, status: 401 });
    await expect(listStudyImages('1.2.3', fetcher as unknown as typeof fetch)).rejects.toThrow('HTTP 401');
  });
});

describe('filmPrinterWarning', () => {
  it('is quiet when printing is off or the printer is normal', () => {
    expect(filmPrinterWarning({ enabled: false, reachable: false })).toBeUndefined();
    expect(filmPrinterWarning({ enabled: true, reachable: true, status: 'NORMAL' })).toBeUndefined();
  });
  it('explains an unreachable printer and an empty film tray', () => {
    expect(filmPrinterWarning({ enabled: true, reachable: false })).toMatch(/no responde/);
    expect(filmPrinterWarning({ enabled: true, reachable: true, status: 'WARNING', statusInfo: 'SUPPLY EMPTY' })).toMatch(/película de 10x12/);
  });
});
