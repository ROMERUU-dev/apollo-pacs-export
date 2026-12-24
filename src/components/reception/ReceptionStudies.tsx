import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { ApiError } from '../../api/client';
import {
  getReportStatuses, getStudies, launchStudyViewer, reportPdfUrl, safeViewerUrl,
  type ReportState, type StudySummary,
} from '../../api/studies';
import { PdfPrintError, printApiPdf } from '../../lib/printPdf';
import { StudyDeliveryDialog } from '../studies/StudyDeliveryDialog';
import { studyHasPatient } from '../../domain/resultsDelivery';
import { StudyThumb } from '../studies/StudyThumb';
import { CLINIC_TIME_ZONE } from '../../lib/clinicTime';

/**
 * Recepción · Estudios: buscar un estudio, ver sus imágenes (visor en modo consulta) e imprimir
 * el reporte firmado. Las imágenes se imprimen desde el visor (botón Imprimir → papel).
 * Recepción nunca ve borradores: la API solo entrega el PDF cuando el reporte está firmado.
 */

const PAGE_SIZE = 30;
const MODALITIES = ['', 'US', 'DX', 'MG', 'PX'];
const RECEPTION_VIEWER_WINDOW = 'belstrel-visor-recepcion';

function friendly(error: unknown, action: string): string {
  if (error instanceof PdfPrintError) return error.message;
  if (error instanceof ApiError) {
    if (error.status === 401 || error.status === 403) return 'Tu sesión no tiene permiso o expiró. Vuelve a entrar.';
    if (error.status === 409) return 'Las imágenes de este estudio todavía no están disponibles.';
    if (error.status >= 500) return `El servidor tuvo un problema al ${action}. Intenta de nuevo en un momento.`;
    return error.message || `No se pudo ${action}.`;
  }
  return `Sin conexión con el servidor; no se pudo ${action}.`;
}

function when(value?: string): string {
  if (!value) return 'Fecha no disponible';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString('es-MX', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: CLINIC_TIME_ZONE });
}

/** Sin paciente ligado (patient_id vacío) no hay a quién mandarle el enlace. */
const hasPatient = (study: StudySummary) => studyHasPatient(study);

export function ReceptionStudies() {
  const [draft, setDraft] = useState('');
  const [search, setSearch] = useState('');
  const [modality, setModality] = useState('');
  const [page, setPage] = useState(1);
  const [items, setItems] = useState<StudySummary[]>([]);
  const [totalPages, setTotalPages] = useState(1);
  const [reports, setReports] = useState<Record<string, { status: ReportState }>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>();
  const [notice, setNotice] = useState<{ kind: 'ok' | 'error'; text: string }>();
  const [busy, setBusy] = useState<string>();
  const [delivering, setDelivering] = useState<StudySummary>();
  const request = useRef(0);

  const load = useCallback(async () => {
    const mine = ++request.current;
    setLoading(true);
    setError(undefined);
    try {
      const result = await getStudies({ search, modality, page, pageSize: PAGE_SIZE });
      if (mine !== request.current) return;
      setItems(result.items);
      setTotalPages(result.totalPages);
      try {
        const statuses = await getReportStatuses(result.items.flatMap((item) => item.studyInstanceUid ? [item.studyInstanceUid] : []));
        if (mine === request.current) setReports(statuses);
      } catch {
        // Sin estado del reporte la lista sigue sirviendo; Imprimir reporte avisará si no está firmado.
        if (mine === request.current) setReports({});
      }
    } catch (e) {
      if (mine !== request.current) return;
      setItems([]);
      setError(friendly(e, 'buscar estudios'));
    } finally {
      if (mine === request.current) setLoading(false);
    }
  }, [search, modality, page]);

  useEffect(() => { void load(); }, [load]);

  function submit(event: FormEvent) {
    event.preventDefault();
    setPage(1);
    setSearch(draft.trim());
  }

  async function openViewer(study: StudySummary) {
    setNotice(undefined);
    // Se abre la ventana dentro del clic para que el bloqueador de ventanas la permita.
    const win = window.open('', RECEPTION_VIEWER_WINDOW);
    setBusy(`viewer:${study.id}`);
    try {
      const launch = await launchStudyViewer(study.id);
      const url = safeViewerUrl(launch.viewerUrl);
      if (!url) throw new Error('El servidor devolvió una dirección de visor no válida.');
      if (win && !win.closed) { win.location.href = url; win.focus(); } else window.open(url, RECEPTION_VIEWER_WINDOW);
    } catch (e) {
      win?.close();
      setNotice({ kind: 'error', text: friendly(e, 'abrir las imágenes') });
    } finally {
      setBusy(undefined);
    }
  }

  async function printReport(study: StudySummary) {
    setNotice(undefined);
    if (!study.studyInstanceUid) return;
    setBusy(`report:${study.id}`);
    try {
      await printApiPdf(reportPdfUrl(study.studyInstanceUid), 'Este estudio aún no tiene reporte firmado.');
      setNotice({ kind: 'ok', text: `Reporte de ${study.patientName} listo; elige la impresora.` });
    } catch (e) {
      setNotice({ kind: 'error', text: friendly(e, 'abrir el reporte') });
    } finally {
      setBusy(undefined);
    }
  }

  return (
    <section className="table-screen reception-studies">
      <div className="table-tools">
        <div><h2>Estudios</h2><p>Ver imágenes, imprimir reportes firmados y entregar resultados (WhatsApp del paciente o QR). Las imágenes se imprimen desde el visor con Imprimir.</p></div>
        <button className="secondary-action" onClick={() => void load()} disabled={loading}>Actualizar</button>
      </div>
      <form className="reception-studies__bar" onSubmit={submit}>
        <label className="studylist__search">
          <span aria-hidden="true">⌕</span>
          <input type="search" value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Paciente, PatientID, estudio o accession" aria-label="Buscar estudio" />
        </label>
        <div className="reception-studies__mods" role="group" aria-label="Modalidad">
          {MODALITIES.map((m) => (
            <button type="button" key={m || 'all'} className={modality === m ? 'active' : ''} onClick={() => { setPage(1); setModality(m); }}>{m || 'Todas'}</button>
          ))}
        </div>
        <button className="primary-action" type="submit">Buscar</button>
      </form>
      {notice && <div className={`inline-notice ${notice.kind === 'error' ? 'error' : 'success'}`} role="status">{notice.text}</div>}
      {error && <div className="inline-notice error">{error}</div>}
      {loading && !items.length && <p className="reception-studies__empty">Buscando estudios…</p>}
      {!loading && !error && !items.length && <p className="reception-studies__empty">No hay estudios que coincidan.</p>}
      <div className="reception-studies__list" aria-busy={loading}>
        {items.map((study) => {
          const signed = !!study.studyInstanceUid && reports[study.studyInstanceUid]?.status === 'final';
          return (
            <article className="reception-study" key={study.id}>
              <StudyThumb studyUid={study.studyInstanceUid} instanceCount={study.instanceCount} />
              <div className="reception-study__main">
                <div className="reception-study__top">
                  <span className="modality-chip">{study.modality}</span>
                  <strong>{study.patientName}</strong>
                </div>
                <span>{study.description}</span>
                <small>{study.medicalRecordNumber ? `PatientID ${study.medicalRecordNumber} · ` : ''}{when(study.performedAt)}{study.instanceCount ? ` · ${study.instanceCount} imagen${study.instanceCount === 1 ? '' : 'es'}` : ''}</small>
              </div>
              <span className={`reception-study__report ${signed ? 'is-signed' : ''}`}>{signed ? 'Reporte firmado' : 'Sin reporte firmado'}</span>
              <div className="reception-study__actions">
                <button type="button" className="secondary-action" disabled={!study.viewerAvailable || !!busy} title={study.viewerAvailable ? undefined : 'Las imágenes aún no están disponibles'} onClick={() => void openViewer(study)}>
                  {busy === `viewer:${study.id}` ? 'Abriendo…' : 'Ver imágenes'}
                </button>
                <button type="button" className="primary-action" disabled={!signed || !!busy} title={signed ? 'Impresora de recepción' : 'El médico aún no firma el reporte'} onClick={() => void printReport(study)}>
                  {busy === `report:${study.id}` ? 'Abriendo…' : 'Imprimir reporte'}
                </button>
                <button type="button" className="secondary-action" disabled={!hasPatient(study)} title={hasPatient(study) ? 'WhatsApp del paciente, QR del estudio o reenviar desde recepción' : 'Primero une el estudio a un paciente'} onClick={() => setDelivering(study)}>
                  Entregar
                </button>
              </div>
            </article>
          );
        })}
      </div>
      {delivering && <StudyDeliveryDialog studyId={delivering.id} patientName={delivering.patientName} studyLabel={`${delivering.modality ? `${delivering.modality} · ` : ''}${delivering.description} · ${when(delivering.performedAt)}`} onClose={() => setDelivering(undefined)} />}
      {totalPages > 1 && (
        <nav className="reception-studies__pages" aria-label="Páginas">
          <button type="button" className="secondary-action" disabled={page <= 1 || loading} onClick={() => setPage(page - 1)}>Anterior</button>
          <span>Página {page} de {totalPages}</span>
          <button type="button" className="secondary-action" disabled={page >= totalPages || loading} onClick={() => setPage(page + 1)}>Siguiente</button>
        </nav>
      )}
    </section>
  );
}
