import { apiRequest } from '../client';
import { apiConfig } from '../config';

/** Film layouts the API accepts: columns x rows on one 10x12 film. */
export type FilmLayout = '1x1' | '2x1' | '1x2' | '2x2';
export const FILM_LAYOUTS: { value: FilmLayout; label: string; capacity: number }[] = [
  { value: '1x1', label: '1 imagen', capacity: 1 },
  { value: '2x1', label: '2 lado a lado', capacity: 2 },
  { value: '1x2', label: '2 arriba y abajo', capacity: 2 },
  { value: '2x2', label: '4 imágenes', capacity: 4 },
];
export const MAX_FILM_COPIES = 5;

export interface FilmPrinterStatus {
  enabled: boolean;
  reachable: boolean;
  status?: string | null;
  statusInfo?: string | null;
  printerName?: string | null;
  filmSize?: string | null;
}

export interface FilmImageSelection {
  sopInstanceUid: string;
  windowCenter?: number;
  windowWidth?: number;
}

export interface FilmPrintResult {
  images: number;
  filmSize: string;
  warnings: string[];
}

/** One image of a study, as listed by DICOMweb (QIDO-RS) through the staff gateway. */
export interface StudyImage {
  seriesInstanceUid: string;
  sopInstanceUid: string;
  instanceNumber?: number;
  seriesNumber?: number;
  seriesDescription?: string;
  thumbnailUrl: string;
}

interface FilmPrinterStatusRead {
  enabled: boolean;
  reachable: boolean;
  status?: string | null;
  status_info?: string | null;
  printer_name?: string | null;
  film_size?: string | null;
}

interface FilmPrintRead { status: 'sent'; images: number; film_size: string; warnings: string[] }

const FILM_TIMEOUT_MS = 60_000;
const DICOMWEB_ROOT = '/dicom-web';

export async function getFilmPrinterStatus(): Promise<FilmPrinterStatus> {
  const value = await apiRequest<FilmPrinterStatusRead>('/film-printer/status', { method: 'GET', timeoutMs: 15_000 });
  if (!value) return { enabled: false, reachable: false };
  return {
    enabled: value.enabled, reachable: value.reachable, status: value.status, statusInfo: value.status_info,
    printerName: value.printer_name, filmSize: value.film_size,
  };
}

export async function printFilm(studyId: string, images: FilmImageSelection[], layout: FilmLayout, copies: number): Promise<FilmPrintResult> {
  const value = await apiRequest<FilmPrintRead>(apiConfig.studiesPath + '/' + encodeURIComponent(studyId) + '/film-prints', {
    method: 'POST',
    timeoutMs: FILM_TIMEOUT_MS,
    json: {
      images: images.map((image) => ({
        sop_instance_uid: image.sopInstanceUid,
        ...(image.windowCenter !== undefined && image.windowWidth !== undefined
          ? { window_center: image.windowCenter, window_width: image.windowWidth } : {}),
      })),
      layout,
      copies,
    },
  });
  if (!value) throw new Error('La impresora no confirmó el envío.');
  return { images: value.images, filmSize: value.film_size, warnings: value.warnings ?? [] };
}

type DicomJson = Record<string, { Value?: unknown[] } | undefined>;
const text = (item: DicomJson, tag: string) => { const value = item[tag]?.Value?.[0]; return typeof value === 'string' ? value : undefined; };
const number = (item: DicomJson, tag: string) => { const value = item[tag]?.Value?.[0]; const parsed = Number(value); return value === undefined || !Number.isFinite(parsed) ? undefined : parsed; };

/** Lists the images of a study, ordered by series then instance number. */
export async function listStudyImages(studyInstanceUid: string, fetcher: typeof fetch = fetch): Promise<StudyImage[]> {
  const study = encodeURIComponent(studyInstanceUid);
  const response = await fetcher(`${DICOMWEB_ROOT}/studies/${study}/instances?includefield=0008103E&includefield=00200011`, {
    headers: { Accept: 'application/dicom+json' },
    credentials: 'same-origin',
  });
  if (!response.ok) throw new Error(`No se pudieron cargar las imágenes del estudio (HTTP ${response.status}).`);
  const items = (await response.json()) as DicomJson[];
  return items
    .map((item) => {
      const seriesInstanceUid = text(item, '0020000E') ?? '';
      const sopInstanceUid = text(item, '00080018') ?? '';
      return {
        seriesInstanceUid,
        sopInstanceUid,
        instanceNumber: number(item, '00200013'),
        seriesNumber: number(item, '00200011'),
        seriesDescription: text(item, '0008103E'),
        thumbnailUrl: `${DICOMWEB_ROOT}/studies/${study}/series/${encodeURIComponent(seriesInstanceUid)}/instances/${encodeURIComponent(sopInstanceUid)}/rendered?viewport=192,192`,
      };
    })
    .filter((image) => image.seriesInstanceUid && image.sopInstanceUid)
    .sort((a, b) => (a.seriesNumber ?? 0) - (b.seriesNumber ?? 0) || (a.instanceNumber ?? 0) - (b.instanceNumber ?? 0));
}

/** Plain-language status for the reception/doctor; undefined when the printer is ready. */
export function filmPrinterWarning(status: FilmPrinterStatus | undefined): string | undefined {
  if (!status?.enabled) return undefined;
  if (!status.reachable) return 'La impresora de placas no responde. Revisa que esté encendida.';
  if (status.status && status.status.toUpperCase() !== 'NORMAL') {
    const info = (status.statusInfo ?? '').toUpperCase();
    if (info.includes('SUPPLY EMPTY') || info.includes('EMPTY')) return 'La impresora reporta que falta película de 10x12. El trabajo quedará en cola hasta que se cargue.';
    return `La impresora reporta ${status.status}${status.statusInfo ? ` (${status.statusInfo})` : ''}.`;
  }
  return undefined;
}
