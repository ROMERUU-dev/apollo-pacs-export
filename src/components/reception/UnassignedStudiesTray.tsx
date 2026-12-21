import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError } from '../../api/client';
import {
  typedName, unassignedStudiesApi,
  type PatientSuggestion, type RecentAssignment, type UnassignedStudy,
} from '../../api/unassignedStudies';

const REFRESH_MS = 60_000;

/** Mensaje en español para Recepción; los 404/409 del servidor ya vienen en español. */
function friendlyError(error: unknown, action: string): string {
  if (error instanceof ApiError) {
    if (error.status === 409 || error.status === 404) return error.message;
    if (error.status === 401 || error.status === 403) return 'Tu sesión no tiene permiso o expiró. Vuelve a entrar.';
    if (error.status >= 500) return `El servidor tuvo un problema al ${action}. Intenta de nuevo en un momento.`;
    return `No se pudo ${action}. Revisa los datos e intenta de nuevo.`;
  }
  return `Sin conexión con el servidor; no se pudo ${action}. Revisa la red e intenta de nuevo.`;
}
const isConflict = (error: unknown) => error instanceof ApiError && (error.status === 409 || error.status === 404);
const shortDate = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString('es-MX', { day: '2-digit', month: '2-digit', year: 'numeric' });
const ageFrom = (birthDate: string) => Math.max(0, Math.floor((Date.now() - new Date(`${birthDate}T12:00:00`).getTime()) / 31_557_600_000));
const sexLabel = (sex: string) => sex === 'female' ? 'Mujer' : sex === 'male' ? 'Hombre' : 'Sexo sin registrar';
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
function when(study: UnassignedStudy): string {
  if (!study.study_date) return new Date(study.received_at).toLocaleString('es-MX', { dateStyle: 'medium', timeStyle: 'short' });
  const date = new Date(`${study.study_date}T12:00:00`).toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric' });
  return study.study_time ? `${date} · ${study.study_time.slice(0, 5)}` : date;
}
const orderTime = (iso: string | null) => iso ? new Date(iso).toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' }) : '';
function matchLabel(score: number): { text: string; tone: 'high' | 'medium' | 'low' } {
  if (score >= 75) return { text: 'Coincidencia alta', tone: 'high' };
  if (score >= 50) return { text: 'Coincidencia media', tone: 'medium' };
  return { text: 'Coincidencia baja', tone: 'low' };
}

interface PendingJoin { patient: PatientSuggestion; fromSearch: boolean }
interface Undoable { studyId: string; message: string }

/**
 * Bandeja de Recepción para los estudios que el técnico capturó a mano en el equipo: llegan sin
 * paciente y aquí se unen al expediente correcto. Solo una coincidencia alta y única se une en un
 * clic; todo lo demás pide confirmar viendo nombre, edad, sexo y teléfono. Deshacer queda a la mano.
 */
export function UnassignedStudiesTray({ onCountChange, onChanged }: { onCountChange?: (count: number) => void; onChanged?: () => void | Promise<void> }) {
  const [studies, setStudies] = useState<UnassignedStudy[]>([]);
  const [total, setTotal] = useState(0);
  const [recent, setRecent] = useState<RecentAssignment[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string>();
  const [selectedId, setSelectedId] = useState<string>();
  const [suggestions, setSuggestions] = useState<PatientSuggestion[]>();
  const [suggestionsError, setSuggestionsError] = useState<string>();
  const [suggestionsTry, setSuggestionsTry] = useState(0);
  const [orderChoice, setOrderChoice] = useState<Record<string, string>>({});
  const [search, setSearch] = useState('');
  const [results, setResults] = useState<PatientSuggestion[]>();
  const [searchError, setSearchError] = useState<string>();
  const [pending, setPending] = useState<PendingJoin>();
  const [busy, setBusy] = useState<'join' | 'undo'>();
  const [error, setError] = useState<string>();
  const [undoable, setUndoable] = useState<Undoable>();
  const selectedRef = useRef<string | undefined>(undefined);
  selectedRef.current = selectedId;

  const selected = studies.find((item) => item.id === selectedId);

  const load = useCallback(async (select?: string) => {
    try {
      const [page, latest] = await Promise.all([unassignedStudiesApi.list(), unassignedStudiesApi.recent()]);
      setStudies(page.items); setTotal(page.total); setRecent(latest); onCountChange?.(page.total);
      setSelectedId((current) => {
        const wanted = select ?? current;
        return wanted && page.items.some((item) => item.id === wanted) ? wanted : page.items[0]?.id;
      });
      setLoadError(undefined);
    } catch (e) { setLoadError(friendlyError(e, 'cargar la bandeja')); } finally { setLoaded(true); }
  }, [onCountChange]);
  useEffect(() => {
    void load();
    const timer = window.setInterval(() => { void load(); }, REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [load]);

  // Al cambiar de estudio todo lo elegido para el anterior se olvida.
  useEffect(() => { setSearch(''); setResults(undefined); setOrderChoice({}); setPending(undefined); }, [selectedId]);
  useEffect(() => {
    setSuggestions(undefined); setSuggestionsError(undefined);
    if (!selectedId) return;
    let alive = true;
    unassignedStudiesApi.suggestions(selectedId)
      .then((items) => { if (alive) setSuggestions(items); })
      .catch((e) => { if (alive) setSuggestionsError(friendlyError(e, 'buscar sugerencias')); });
    return () => { alive = false; };
  }, [selectedId, suggestionsTry]);

  useEffect(() => {
    setResults(undefined); setSearchError(undefined);
    const text = search.trim();
    if (!selectedId || text.length < 2) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      unassignedStudiesApi.search(selectedId, text, controller.signal)
        .then((items) => { if (!controller.signal.aborted) setResults(items); })
        .catch((e) => { if (!controller.signal.aborted) setSearchError(friendlyError(e, 'buscar al paciente')); });
    }, 300);
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, [search, selectedId]);

  function chosenOrderFor(item: PatientSuggestion): string | null {
    const choice = orderChoice[item.patient_id];
    if (choice === 'none') return null;
    if (choice && item.open_orders.some((order) => order.id === choice)) return choice;
    return item.open_orders[0]?.id ?? null;
  }

  function requestJoin(item: PatientSuggestion, fromSearch: boolean) {
    const runnerUp = suggestions?.[1];
    // Un clic solo si es la primera sugerencia, alta, y ninguna otra se le acerca ni trae el nombre igual.
    const onlyClearMatch = !fromSearch && suggestions?.length && suggestions[0].patient_id === item.patient_id
      && item.score >= 75 && (!runnerUp || (runnerUp.score < 60 && !runnerUp.reasons.includes('Nombre igual')));
    if (onlyClearMatch) void join(item, chosenOrderFor(item)); else setPending({ patient: item, fromSearch });
  }

  async function join(item: PatientSuggestion, orderId: string | null) {
    if (!selected) return;
    const study = selected;
    setBusy('join'); setError(undefined); setPending(undefined); setUndoable(undefined);
    try {
      const result = await unassignedStudiesApi.assign(study.id, item.patient_id, orderId);
      const order = item.open_orders.find((o) => o.id === orderId);
      setUndoable({ studyId: study.id, message: `Estudio de «${typedName(study.source_patient_name)}» unido a ${result.patient_name ?? item.full_name}${order ? ` y a su orden ${order.accession_number}` : ''}. Ya aparece en su expediente para enviarlo.` });
      // Pasa solo al siguiente, a menos que la recepcionista ya haya elegido otro.
      const index = studies.findIndex((s) => s.id === study.id);
      const next = selectedRef.current === study.id ? (studies[index + 1] ?? studies[index - 1])?.id : selectedRef.current;
      await load(next);
      await onChanged?.();
    } catch (e) {
      setError(friendlyError(e, 'unir el estudio'));
      if (isConflict(e)) await load(study.id);
    } finally { setBusy(undefined); }
  }

  async function undo(studyId: string) {
    setBusy('undo'); setError(undefined); setUndoable(undefined);
    try {
      const move = recent.find((item) => item.study.id === studyId && item.event.action === 'patient_reassigned');
      if (move) {
        const result = await unassignedStudiesApi.undoReassign(studyId);
        setUndoable({ studyId: '', message: `Listo, se deshizo el cambio. El estudio regresó a ${result.patient_name ?? 'su paciente anterior'}.${result.notes.length ? ` ${result.notes.join(' ')}` : ''}` });
      } else {
        const result = await unassignedStudiesApi.undo(studyId);
        setUndoable({ studyId: '', message: `Listo, se deshizo. El estudio regresó a la bandeja.${result.note ? ` ${result.note}` : ''}` });
      }
      await load(studyId);
      await onChanged?.();
    } catch (e) {
      setError(friendlyError(e, 'deshacer'));
      if (isConflict(e)) await load();
    } finally { setBusy(undefined); }
  }

  function renderCard(item: PatientSuggestion, fromSearch: boolean) {
    const label = matchLabel(item.score);
    const chosen = chosenOrderFor(item);
    return <article className="suggestion-card" key={`${fromSearch ? 's' : 'g'}-${item.patient_id}`}>
      <header>
        <span><b>{item.full_name}</b><small>{ageFrom(item.birth_date)} años · {sexLabel(item.sex)} · nac. {shortDate(item.birth_date)} · ID {item.mrn}{item.phone ? ` · Tel. ${item.phone}` : ''}</small></span>
        {!fromSearch && <i className={`match-pill ${label.tone}`}>{label.text}</i>}
      </header>
      {item.reasons.length > 0 && <ul className="suggestion-reasons">{item.reasons.map((reason) => <li key={reason}>{reason}</li>)}</ul>}
      {item.open_orders.length > 0 && <fieldset className="suggestion-orders">
        <legend>Unir también a su orden de ese día</legend>
        {item.open_orders.map((order) => <label key={order.id}><input type="radio" name={`order-${fromSearch ? 's' : 'g'}-${item.patient_id}`} checked={chosen === order.id} onChange={() => setOrderChoice({ ...orderChoice, [item.patient_id]: order.id })} /><span>{order.modality} · {order.description ?? 'Estudio'} · {orderTime(order.scheduled_at)} <small>({order.accession_number})</small></span></label>)}
        <label><input type="radio" name={`order-${fromSearch ? 's' : 'g'}-${item.patient_id}`} checked={chosen === null} onChange={() => setOrderChoice({ ...orderChoice, [item.patient_id]: 'none' })} /><span>Solo a su expediente, sin orden</span></label>
      </fieldset>}
      {pending && pending.patient.patient_id === item.patient_id && pending.fromSearch === fromSearch
        ? <ConfirmJoin patient={item} order={item.open_orders.find((o) => o.id === chosen)} busy={!!busy} onCancel={() => setPending(undefined)} onConfirm={() => void join(item, chosenOrderFor(item))} />
        : <button className={fromSearch || label.tone !== 'high' ? 'secondary-action' : 'primary-action'} disabled={!!busy} onClick={() => requestJoin(item, fromSearch)}>{busy === 'join' ? 'Uniendo…' : 'Unir a este paciente'}</button>}
    </article>;
  }

  const recentToShow = recent.filter((item) => item.study.id !== undoable?.studyId);

  return <section className="unassigned-tray">
    <div className="table-tools">
      <div><h2>Estudios sin paciente</h2><p>Llegaron del equipo sin paciente porque se capturaron a mano. Únelos al expediente correcto para que aparezcan en su historial y se puedan enviar.</p></div>
      <button className="secondary-action" disabled={!!busy} onClick={() => { setError(undefined); if (suggestionsError) setSuggestionsTry((n) => n + 1); void load(); }}>Actualizar</button>
    </div>
    {undoable && <div className="inline-notice success unassigned-undo" role="status">
      <span>{undoable.message}</span>
      {undoable.studyId && <button className="secondary-action" disabled={!!busy} onClick={() => void undo(undoable.studyId)}>{busy === 'undo' ? 'Deshaciendo…' : 'Deshacer'}</button>}
      <button className="icon-action" aria-label="Cerrar aviso" onClick={() => setUndoable(undefined)}>×</button>
    </div>}
    {error && <div className="inline-notice error" role="alert">{error}</div>}

    {loadError && !studies.length ? <div className="inline-notice error unassigned-undo" role="alert"><span>{loadError}</span><button className="secondary-action" onClick={() => void load()}>Reintentar</button></div> :
      !loaded ? <div className="empty-table">Cargando…</div> :
        !studies.length ? <div className="empty-table">No hay estudios sin paciente. Todo lo que llegó de los equipos ya está en su expediente.</div> :
          <div className="unassigned-layout">
            <div className="unassigned-list" aria-label="Estudios sin paciente">
              <small className="unassigned-count">{plural(total, 'estudio por unir', 'estudios por unir')}{loadError ? ' · sin conexión, mostrando lo último' : ''}</small>
              {studies.map((study) => <button key={study.id} className={study.id === selectedId ? 'unassigned-card selected' : 'unassigned-card'} onClick={() => { setError(undefined); setSelectedId(study.id); }} aria-pressed={study.id === selectedId}>
                <span className="unassigned-card__top">{study.modalities.map((m) => <i className="modality-chip" key={m}>{m}</i>)}<small>{when(study)}</small></span>
                <strong>{typedName(study.source_patient_name)}</strong>
                <small>{study.description || 'Sin descripción'} · {plural(study.instance_count, 'imagen', 'imágenes')}</small>
                {study.source_patient_identifier && <small className="mono">ID tecleado: {study.source_patient_identifier}</small>}
              </button>)}
            </div>

            {selected && <div className="unassigned-detail">
              <div className="unassigned-typed">
                <span className="panel-kicker">LO QUE SE TECLEÓ EN EL EQUIPO</span>
                <strong>{typedName(selected.source_patient_name)}</strong>
                <small>{selected.modalities.join(', ') || 'Sin modalidad'} · {selected.description || 'Sin descripción'} · {when(selected)}{selected.source_patient_identifier ? ` · ID ${selected.source_patient_identifier}` : ''}</small>
              </div>

              <h3>¿De quién es?</h3>
              {suggestionsError ? <div className="inline-notice error unassigned-undo"><span>{suggestionsError}</span><button className="secondary-action" onClick={() => setSuggestionsTry((n) => n + 1)}>Reintentar</button></div> :
                suggestions === undefined ? <div className="dialog-state">Buscando pacientes parecidos…</div> :
                  !suggestions.length ? <div className="dialog-state">No encontramos a nadie parecido. Búscalo abajo por nombre, PatientID o teléfono.</div> :
                    <div className="suggestion-list">{suggestions.map((item) => renderCard(item, false))}</div>}

              <div className="unassigned-search">
                <label>¿No es ninguno? Busca al paciente<input className="dialog-search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Nombre y apellido, PatientID o teléfono" /></label>
                {search.trim().length >= 2 && (searchError ? <div className="inline-notice error">{searchError}</div> :
                  results === undefined ? <div className="dialog-state">Buscando…</div> :
                    !results.length ? <div className="dialog-state">Nadie con ese nombre, PatientID o teléfono. Revisa cómo se escribe; si de verdad es paciente nuevo, dalo de alta en Órdenes y regresa aquí.</div> :
                      <div className="suggestion-list">{results.map((item) => renderCard(item, true))}</div>)}
              </div>
            </div>}
          </div>}

    {recentToShow.length > 0 && <section className="unassigned-recent">
      <h3>Unidos y corregidos en las últimas 48 horas</h3>
      {recentToShow.map((item) => <div className="unassigned-recent__row" key={item.event.id}>
        <span>{item.event.action === 'patient_reassigned' && <i className="modality-chip">Cambio de paciente</i>} <b>{typedName(item.study.source_patient_name)}</b> → {item.patient_name} <small>ID {item.mrn} · {item.study.modalities.join(', ')}{item.order ? ` · orden ${item.order.accession_number}` : ' · sin orden'} · por {item.event.actor} · {new Date(item.event.created_at).toLocaleString('es-MX', { dateStyle: 'short', timeStyle: 'short' })}</small></span>
        <button className="secondary-action" disabled={!!busy} onClick={() => void undo(item.study.id)}>Deshacer</button>
      </div>)}
    </section>}
  </section>;
}

function ConfirmJoin({ patient, order, busy, onCancel, onConfirm }: { patient: PatientSuggestion; order?: { accession_number: string }; busy: boolean; onCancel: () => void; onConfirm: () => void }) {
  const confirmRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    confirmRef.current?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
    confirmRef.current?.focus();
  }, []);
  return <div className="join-confirm" role="dialog" aria-label="Confirmar unión" onKeyDown={(event) => { if (event.key === 'Escape') onCancel(); }}>
    <strong>¿Unir este estudio a {patient.full_name}?</strong>
    <p>{ageFrom(patient.birth_date)} años · {sexLabel(patient.sex)} · nac. {shortDate(patient.birth_date)} · ID {patient.mrn}{patient.phone ? ` · Tel. ${patient.phone}` : ''}</p>
    <p>{order ? `También se une a su orden ${order.accession_number}.` : 'Solo a su expediente, sin orden.'} Revisa que sea la misma persona: el estudio aparecerá en su portal.</p>
    <div className="dialog-actions"><button className="secondary-action" onClick={onCancel}>Cancelar</button><button ref={confirmRef} className="primary-action" disabled={busy} onClick={onConfirm}>Sí, unir</button></div>
  </div>;
}
