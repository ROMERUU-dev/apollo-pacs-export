import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MonitorSmartphone, Printer, Search, Send } from 'lucide-react';
import { getFilmPrinterStatus, type FilmPrinterStatus } from '../api/filmPrint';
import { ApiError } from '../api/client';
import { foldText } from '../domain/reception';
import { operationsApi } from '../api/operations';
import { getStudies, launchStudyViewer, safeViewerUrl, type StudySummary } from '../api/studies';
import { FilmPrintDialog } from '../components/filmPrint';
import { StudyThumb } from '../components/studies/StudyThumb';
import { StudyDeliveryDialog } from '../components/studies/StudyDeliveryDialog';
import { studyHasPatient } from '../domain/resultsDelivery';
import {
  closeViewerWindow,
  openStudyViewerWindow,
  resolveViewerPlacement,
  screensApiAvailable,
  screensPermission,
  viewerWindowIsOpen,
  type ViewerPlacement,
} from '../lib/viewerWindow';

/** Cada cuánto se vuelve a pedir la lista (solo con la pestaña visible). */
export const LIST_POLL_MS = 5_000;
/** Fallos seguidos (sin sesión o sin red) antes de avisar que la lista ya no se está actualizando. */
export const STALE_AFTER_FAILURES = 3;
const RELOGIN_KEY = 'belstrel-medico-relogin-at';

/**
 * La sesión se venció: recargar la página deja que el login vuelva a entrar solo (si Keycloak
 * aún tiene sesión) o muestra la pantalla de contraseña. Solo una vez por minuto, para no hacer bucle.
 */
export function reloginOnce(now = Date.now(), storage: Pick<Storage, 'getItem' | 'setItem'> = sessionStorage, reload = () => window.location.reload()): boolean {
  const last = Number(storage.getItem(RELOGIN_KEY) || 0);
  if (now - last < 60_000) return false;
  storage.setItem(RELOGIN_KEY, String(now));
  reload();
  return true;
}

/** Cuánto tiempo un estudio recién llegado lleva la marca "Nuevo". */
const FRESH_MS = 15 * 60_000;
/** Cada cuánto se revisa si el reporte del estudio abierto ya se firmó. */
export const SIGN_POLL_MS = 3_000;

/** Identifica la firma vigente de un reporte: cambia al firmar o volver a firmar. */
export function signatureMark(report: { final?: { version: number; finalized_at?: string | null } | null }): string {
  return report.final ? `${report.final.version}:${report.final.finalized_at ?? ''}` : '';
}
/** Modalidades que se imprimen en placa (DRYPIX). El ultrasonido se imprime en papel desde el visor. */
const FILM_MODALITIES = new Set(['DX', 'CR', 'DR', 'MG', 'PX', 'IO']);

/** DICOM person name ("CASTRO MUÑOZ^ADILENE^^^") as read by people: "CASTRO MUÑOZ ADILENE". */
export function displayName(raw?: string): string {
  return (raw || '').split('^').map((p) => p.trim()).filter(Boolean).join(' ') || 'Paciente sin nombre';
}

function timeLabel(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const today = new Date();
  const sameDay = d.toDateString() === today.toDateString();
  const hm = d.toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' });
  return sameDay ? hm : `${d.toLocaleDateString('es-MX', { day: '2-digit', month: 'short' })} ${hm}`;
}

/**
 * Lista de estudios (médico). Se actualiza sola cada pocos segundos: los estudios que van llegando
 * aparecen arriba con la marca "Nuevo" y el conteo de imágenes sube mientras el equipo sigue
 * mandando. Abrir un estudio usa SIEMPRE la misma ventana del visor; con dos pantallas esa ventana
 * se coloca en la otra pantalla (la lista se queda en la lateral, el visor en la del iMac).
 */
export function DoctorPage() {
  const [studies, setStudies] = useState<StudySummary[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [query, setQuery] = useState('');
  const [error, setError] = useState<string>();
  const [notice, setNotice] = useState<string>();
  const [printer, setPrinter] = useState<FilmPrinterStatus>();
  const [printing, setPrinting] = useState<StudySummary>();
  const [delivering, setDelivering] = useState<StudySummary>();
  const [fresh, setFresh] = useState<Record<string, number>>({});
  const [growing, setGrowing] = useState<Record<string, boolean>>({});
  const [placement, setPlacement] = useState<ViewerPlacement>();
  const [screensState, setScreensState] = useState<string>('unsupported');
  const [stale, setStale] = useState<'session' | 'network'>();
  const known = useRef<Map<string, number> | null>(null);

  const refresh = useCallback(async () => {
    const r = await getStudies({ page: 1, pageSize: 100 });
    const previous = known.current;
    const next = new Map<string, number>();
    const added: string[] = [];
    const grew: Record<string, boolean> = {};
    for (const s of r.items) {
      next.set(s.id, s.instanceCount);
      if (previous) {
        const before = previous.get(s.id);
        if (before === undefined) added.push(s.id);
        else if (s.instanceCount > before) grew[s.id] = true;
      }
    }
    known.current = next;
    setStudies(r.items);
    setGrowing(grew);
    if (added.length) {
      const now = Date.now();
      setFresh((f) => {
        const copy = { ...f };
        added.forEach((id) => { copy[id] = now; });
        return copy;
      });
    }
    setError(undefined);
    setStale(undefined);
  }, []);

  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let failures = 0;
    const tick = async () => {
      if (stopped) return;
      if (document.visibilityState === 'visible') {
        try {
          await refresh();
          failures = 0;
        } catch (e) {
          failures += 1;
          const sessionLost = e instanceof ApiError && e.status === 401;
          // Antes el error se tragaba y la lista se quedaba congelada sin avisar.
          if (sessionLost && !viewerWindowIsOpen() && reloginOnce()) return;
          if (sessionLost) setStale('session');
          else if (failures >= STALE_AFTER_FAILURES) setStale('network');
          if (!known.current) setError((e as Error).message);
        }
        setLoaded(true);
      }
      if (!stopped) timer = setTimeout(tick, LIST_POLL_MS);
    };
    void tick();
    const onVisible = () => {
      if (document.visibilityState === 'visible') { clearTimeout(timer); void tick(); }
    };
    document.addEventListener('visibilitychange', onVisible);
    // El botón de placa solo aparece si la API tiene la impresión encendida; si falla, se oculta.
    getFilmPrinterStatus().then(setPrinter).catch(() => setPrinter(undefined));
    return () => { stopped = true; clearTimeout(timer); document.removeEventListener('visibilitychange', onVisible); };
  }, [refresh]);

  // Dos pantallas: si el permiso ya está dado, ubicar el visor sin preguntar.
  useEffect(() => {
    let alive = true;
    const load = () => resolveViewerPlacement().then((p) => { if (alive) setPlacement(p); }).catch(() => undefined);
    screensPermission().then((state) => {
      if (!alive) return;
      setScreensState(state);
      if (state === 'granted') void resolveViewerPlacement(load).then((p) => { if (alive) setPlacement(p); }).catch(() => undefined);
    });
    return () => { alive = false; };
  }, []);

  async function enableScreens() {
    try {
      const p = await resolveViewerPlacement();
      setPlacement(p);
      setScreensState('granted');
      setNotice(p ? 'Listo: el visor se abrirá en la otra pantalla.' : 'Solo se detecta una pantalla.');
    } catch {
      setScreensState('denied');
      setNotice('El navegador no dio permiso para usar las dos pantallas.');
    }
  }

  // Abrir la ventana del visor de forma síncrona (para que el bloqueador la permita) y luego
  // apuntarla al visor con el id del estudio para el panel de reporte.
  // Al firmar el reporte se cierra solo la ventana del visor; la lista se queda abierta.
  // One watch per open study: when its report gets signed, only that study's viewer closes.
  const signWatches = useRef(new Map<string, number>());
  const watchSeq = useRef(0);
  useEffect(() => () => { signWatches.current.clear(); }, []);
  function closeViewerWhenSigned(studyId: string) {
    const watch = ++watchSeq.current;
    signWatches.current.set(studyId, watch);
    let before: string | undefined;
    const alive = () => signWatches.current.get(studyId) === watch && viewerWindowIsOpen(studyId);
    const check = async () => {
      if (!alive()) return;
      try {
        const mark = signatureMark(await operationsApi.report(studyId));
        if (!alive()) return;
        if (before === undefined) before = mark;
        else if (mark && mark !== before) {
          signWatches.current.delete(studyId);
          if (closeViewerWindow(studyId)) setNotice('Reporte firmado. Se cerró ese estudio; los demás siguen abiertos.');
          void refresh();
          return;
        }
      } catch { /* sin red un momento: se vuelve a intentar */ }
      setTimeout(() => void check(), SIGN_POLL_MS);
    };
    void check();
  }

  function openViewer(study: StudySummary) {
    const opened = openStudyViewerWindow(study.id, placement);
    if (!opened) { setError('No se pudo abrir el visor; permite las ventanas emergentes para este sitio.'); return; }
    // Already open (left ready by the technician): just bring it forward, never reload it.
    if (opened.reused) {
      if (!signWatches.current.has(study.id)) closeViewerWhenSigned(study.id);
      return;
    }
    const { win } = opened;
    launchStudyViewer(study.id)
      .then((value) => {
        const url = safeViewerUrl(value.viewerUrl);
        if (!url) throw new Error('Belstrel PACS devolvió una URL de visor no segura.');
        const sep = url.includes('?') ? '&' : '?';
        win.location.href = `${url}${sep}apolloStudyId=${encodeURIComponent(study.id)}`;
        closeViewerWhenSigned(study.id);
      })
      .catch((e) => { closeViewerWindow(study.id); setError((e as Error).message); });
  }
  function openStudy(study: StudySummary) {
    setNotice(undefined);
    setFresh((f) => { if (!(study.id in f)) return f; const copy = { ...f }; delete copy[study.id]; return copy; });
    if (!study.viewerAvailable) { setNotice('Este estudio no tiene imágenes disponibles para el visor.'); return; }
    openViewer(study);
  }

  const filtered = useMemo(() => {
    const words = foldText(query).split(/\s+/).filter(Boolean);
    if (!words.length) return studies;
    // Every word must appear somewhere, without accents: "lopez torax" finds "LÓPEZ^MARÍA · TÓRAX PA".
    return studies.filter((s) => {
      const haystack = foldText([displayName(s.patientName), s.description, s.accessionNumber, s.modality, s.medicalRecordNumber].filter(Boolean).join(' '));
      return words.every((word) => haystack.includes(word));
    });
  }, [studies, query]);

  const now = Date.now();
  const canPrintFilm = (s: StudySummary) => !!printer?.enabled && s.viewerAvailable && FILM_MODALITIES.has((s.modality || '').toUpperCase());

  return <div className="screen-page doctor-page">
    <div className="view-label">LISTA DE ESTUDIOS</div>
    <div className="screen-heading"><div><h1 className="screen-title">Lista de estudios</h1><p>Se actualiza sola. Abre un estudio para verlo y reportarlo en el visor.</p></div></div>
    <section className="module-shell studylist">
      <div className="studylist__bar">
        <span className="studylist__search">
          <Search size={15} aria-hidden="true" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar paciente, estudio o accession…"
            aria-label="Buscar estudios"
          />
        </span>
        {screensApiAvailable() && screensState !== 'granted' && screensState !== 'unsupported' && (
          <button type="button" className="studylist__screens" onClick={() => void enableScreens()} title="Abrir el visor en la otra pantalla">
            <MonitorSmartphone size={14} aria-hidden="true" /><span>Usar 2 pantallas</span>
          </button>
        )}
        {placement && <span className="studylist__screens-on" title="El visor se abre en la otra pantalla">2 pantallas</span>}
        <span className="studylist__count"><i className="studylist__live" aria-hidden="true" />{filtered.length} estudio{filtered.length === 1 ? '' : 's'}</span>
      </div>
      <ul className="studylist__list">
        {filtered.map((study) => {
          const isFresh = fresh[study.id] !== undefined && now - fresh[study.id] < FRESH_MS;
          const film = canPrintFilm(study);
          const deliver = studyHasPatient(study);
          return <li key={study.id} className={`${film || deliver ? 'studylist__row' : ''}${isFresh ? ' is-fresh' : ''}`.trim() || undefined}>
            <button type="button" className="studylist__card" onClick={() => openStudy(study)} title="Abrir en el visor">
              <StudyThumb studyUid={study.studyInstanceUid} instanceCount={study.instanceCount} />
              <i className="modality-chip">{study.modality}</i>
              <span className="studylist__main">
                <strong>{displayName(study.patientName)}</strong>
                <small>{study.description || 'Estudio'}{study.accessionNumber ? ` · ${study.accessionNumber}` : ''}</small>
              </span>
              {isFresh && <i className="studylist__new">Nuevo</i>}
              <span className={`studylist__meta${growing[study.id] ? ' is-growing' : ''}`}>
                {study.instanceCount} img{growing[study.id] ? ' · llegando' : ''}
                {study.performedAt ? <em>{timeLabel(study.performedAt)}</em> : null}
              </span>
              {study.status === 'error' && <i className="urgent-chip">Urgente</i>}
              {study.viewerAvailable && <i className="studylist__open" aria-hidden="true">Abrir ↗</i>}
            </button>
            {film && (
              <button type="button" className="studylist__print" onClick={() => setPrinting(study)} title="Imprimir placa" aria-label={`Imprimir placa de ${study.description || 'estudio'}`}>
                <Printer size={15} aria-hidden="true" /><span>Placa</span>
              </button>
            )}
            {deliver && (
              <button type="button" className="studylist__print" onClick={() => setDelivering(study)} title="WhatsApp del paciente, QR del estudio o enlace" aria-label={`Entregar ${study.description || 'estudio'} al paciente`}>
                <Send size={15} aria-hidden="true" /><span>Entregar</span>
              </button>
            )}
          </li>;
        })}
        {!filtered.length && (
          <li className="studylist__empty">{studies.length ? 'Sin resultados para la búsqueda.' : loaded ? 'Sin estudios.' : 'Cargando…'}</li>
        )}
      </ul>
      {stale === 'session' && <div className="inline-notice error doctor-error" role="alert">
        La sesión se cerró y la lista dejó de actualizarse. <button type="button" className="secondary-action" onClick={() => window.location.reload()}>Volver a entrar</button>
      </div>}
      {stale === 'network' && <div className="inline-notice error doctor-error" role="alert">Sin conexión con el servidor: la lista no se está actualizando. Reintentando…</div>}
      {notice && <div className="inline-notice doctor-error">{notice}</div>}
      {error && <div className="inline-notice error doctor-error">{error}</div>}
    </section>
    {delivering && <StudyDeliveryDialog desk="doctor" studyId={delivering.id} patientName={displayName(delivering.patientName)} studyLabel={`${delivering.modality ? `${delivering.modality} · ` : ''}${delivering.description || 'Estudio'}${delivering.performedAt ? ` · ${timeLabel(delivering.performedAt)}` : ''}`} onClose={() => setDelivering(undefined)} />}
    {printing && <FilmPrintDialog study={printing} printer={printer} onClose={() => setPrinting(undefined)} />}
  </div>;
}
