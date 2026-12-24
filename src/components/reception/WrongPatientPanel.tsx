import { useEffect, useState } from 'react';
import { ApiError } from '../../api/client';
import {
  unassignedStudiesApi,
  type PatientSuggestion, type ReassignmentResult, type StudyCorrectionInfo,
} from '../../api/unassignedStudies';

function friendlyError(error: unknown, action: string): string {
  if (error instanceof ApiError) {
    if (error.status === 409 || error.status === 404 || error.status === 422) return error.message;
    if (error.status === 401 || error.status === 403) return 'Tu sesión no tiene permiso o expiró. Vuelve a entrar.';
    if (error.status >= 500) return `El servidor tuvo un problema al ${action}. Intenta de nuevo en un momento.`;
    return `No se pudo ${action}. Revisa los datos e intenta de nuevo.`;
  }
  return `Sin conexión con el servidor, no se pudo ${action}. Revisa la red e intenta de nuevo.`;
}
const shortDate = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString('es-MX', { day: '2-digit', month: '2-digit', year: 'numeric' });
const ageFrom = (birthDate: string) => Math.max(0, Math.floor((Date.now() - new Date(`${birthDate}T12:00:00`).getTime()) / 31_557_600_000));
const sexLabel = (sex: string) => sex === 'female' ? 'Mujer' : sex === 'male' ? 'Hombre' : 'Sexo sin registrar';
const orderTime = (iso: string | null) => iso ? new Date(iso).toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' }) : '';

/**
 * «Las imágenes son de otra persona»: llamaron a un paciente, entró otro y el técnico lo estudió
 * con la orden del primero. Aquí Recepción pasa el estudio al paciente correcto (a su orden si
 * tiene una), la orden original regresa a la Worklist y todo queda en la bitácora, con Deshacer.
 */
export function WrongPatientPanel({ orderId, onSaved }: { orderId: string; onSaved: (message: string) => Promise<void> }) {
  const [studies, setStudies] = useState<StudyCorrectionInfo[]>();
  const [loadError, setLoadError] = useState<string>();
  const [studyId, setStudyId] = useState<string>();
  const [search, setSearch] = useState('');
  const [results, setResults] = useState<PatientSuggestion[]>();
  const [searchError, setSearchError] = useState<string>();
  const [picked, setPicked] = useState<PatientSuggestion>();
  const [orderChoice, setOrderChoice] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState<'move' | 'undo'>();
  const [error, setError] = useState<string>();
  const [done, setDone] = useState<ReassignmentResult>();
  const [undone, setUndone] = useState<string>();

  const load = () => unassignedStudiesApi.correctionForOrder(orderId)
    .then((items) => { setStudies(items); setStudyId((current) => current && items.some((i) => i.study_id === current) ? current : items[0]?.study_id); setLoadError(undefined); })
    .catch((e) => setLoadError(friendlyError(e, 'cargar las imágenes de la orden')));
  useEffect(() => { void load(); }, [orderId]);

  const study = studies?.find((item) => item.study_id === studyId);

  useEffect(() => {
    setResults(undefined); setSearchError(undefined);
    const text = search.trim();
    if (!studyId || text.length < 2) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      unassignedStudiesApi.search(studyId, text, controller.signal)
        .then((items) => { if (!controller.signal.aborted) setResults(items); })
        .catch((e) => { if (!controller.signal.aborted) setSearchError(friendlyError(e, 'buscar al paciente')); });
    }, 300);
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, [search, studyId]);

  function pick(item: PatientSuggestion) {
    setPicked(item); setOrderChoice(item.open_orders[0]?.id ?? null); setError(undefined);
  }

  async function move() {
    if (!study || !picked) return;
    const text = reason.trim().replace(/\s+/g, ' ');
    if (text.length < 3) { setError('Escribe qué pasó (al menos 3 letras); queda en la bitácora.'); return; }
    setBusy('move'); setError(undefined);
    try {
      const result = await unassignedStudiesApi.reassign(study.study_id, picked.patient_id, orderChoice, text);
      setDone(result); setPicked(undefined); setSearch(''); setReason('');
      await onSaved(`Estudio pasado a ${result.patient_name ?? picked.full_name}.`);
    } catch (e) { setError(friendlyError(e, 'mover el estudio')); } finally { setBusy(undefined); }
  }

  async function undo() {
    if (!done) return;
    setBusy('undo'); setError(undefined);
    try {
      const result = await unassignedStudiesApi.undoReassign(done.study_id);
      setDone(undefined);
      setUndone(`Se deshizo: el estudio regresó a ${result.patient_name ?? 'su paciente anterior'}.${result.notes.length ? ` ${result.notes.join(' ')}` : ''}`);
      await load();
      await onSaved('Cambio de paciente deshecho.');
    } catch (e) { setError(friendlyError(e, 'deshacer')); } finally { setBusy(undefined); }
  }

  if (done) return <div className="wrong-patient">
    <div className="inline-notice success" role="status">
      <strong>Listo: el estudio ahora es de {done.patient_name} (ID {done.mrn}).</strong>
      <ul>{done.notes.map((note) => <li key={note}>{note}</li>)}</ul>
    </div>
    {error && <div className="inline-notice error" role="alert">{error}</div>}
    <div className="dialog-actions"><button className="secondary-action" disabled={!!busy} onClick={() => void undo()}>{busy === 'undo' ? 'Deshaciendo…' : 'Deshacer'}</button></div>
    <small className="form-note">También puedes deshacerlo durante 48 horas desde la pestaña Sin paciente.</small>
  </div>;

  if (loadError) return <div className="inline-notice error" role="alert">{loadError} <button className="secondary-action" onClick={() => void load()}>Reintentar</button></div>;
  if (!studies) return <div className="dialog-state">Cargando las imágenes de esta orden…</div>;
  if (!studies.length) return <div className="wrong-patient">{undone && <div className="inline-notice success" role="status">{undone}</div>}<div className="dialog-state">Esta orden no tiene imágenes. Si las imágenes llegaron sin paciente, búscalas en la pestaña Sin paciente.</div></div>;

  const others = (results ?? []).filter((item) => item.patient_id !== study?.patient?.id);

  return <div className="wrong-patient">
    {undone && <div className="inline-notice success" role="status">{undone}</div>}
    <p className="form-note">Úsalo cuando llamaron a un paciente, entró otro y se le hizo el estudio con esta orden. El estudio pasa al paciente correcto y esta orden regresa a la Worklist para hacerle su estudio a {study?.patient?.full_name ?? 'su paciente'}. Su cobro no cambia.</p>
    {studies.length > 1 && <label>Estudio<select value={studyId} onChange={(e) => { setStudyId(e.target.value); setPicked(undefined); }}>{studies.map((item) => <option key={item.study_id} value={item.study_id}>{item.modalities.join(', ')} · {item.description ?? 'Estudio'} · {item.instance_count} imágenes</option>)}</select></label>}
    {study && <div className="unassigned-typed">
      <span className="panel-kicker">Imágenes de esta orden</span>
      <strong>{study.patient?.full_name ?? 'Sin paciente'}</strong>
      <small>{study.modalities.join(', ') || 'Sin modalidad'} · {study.description || 'Sin descripción'} · {study.instance_count} {study.instance_count === 1 ? 'imagen' : 'imágenes'} · llegó {new Date(study.received_at).toLocaleString('es-MX', { dateStyle: 'short', timeStyle: 'short' })}</small>
    </div>}
    {study && study.warnings.length > 0 && <ul className="wrong-patient__warnings">{study.warnings.map((item) => <li key={item}>{item}</li>)}</ul>}

    {!picked && <div className="unassigned-search">
      <label>¿A quién se le hizo en realidad?<input className="dialog-search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Nombre y apellido, expediente o teléfono" autoFocus /></label>
      {search.trim().length >= 2 && (searchError ? <div className="inline-notice error">{searchError}</div> :
        results === undefined ? <div className="dialog-state">Buscando…</div> :
          !others.length ? <div className="dialog-state">Nadie con ese nombre, expediente o teléfono. Si es paciente nuevo, dalo de alta primero (con su orden) y regresa aquí.</div> :
            <div className="suggestion-list">{others.map((item) => <article className="suggestion-card" key={item.patient_id}>
              <header><span><b>{item.full_name}</b><small>{ageFrom(item.birth_date)} años · {sexLabel(item.sex)} · nac. {shortDate(item.birth_date)} · ID {item.mrn}{item.phone ? ` · Tel. ${item.phone}` : ''}</small></span></header>
              <small>{item.open_orders.length ? item.open_orders.length === 1 ? 'Tiene una orden abierta de este tipo hoy' : `Tiene ${item.open_orders.length} órdenes abiertas de este tipo hoy` : 'No tiene orden abierta de este tipo hoy'}</small>
              <button className="secondary-action" onClick={() => pick(item)}>Es esta persona</button>
            </article>)}</div>)}
    </div>}

    {picked && <div className="join-confirm" role="dialog" aria-label="Confirmar cambio de paciente">
      <strong>¿Pasar el estudio de {study?.patient?.full_name} a {picked.full_name}?</strong>
      <p>{ageFrom(picked.birth_date)} años · {sexLabel(picked.sex)} · nac. {shortDate(picked.birth_date)} · ID {picked.mrn}{picked.phone ? ` · Tel. ${picked.phone}` : ''}</p>
      <fieldset className="suggestion-orders">
        <legend>Orden de {picked.full_name}</legend>
        {picked.open_orders.map((order) => <label key={order.id}><input type="radio" name="wrong-patient-order" checked={orderChoice === order.id} onChange={() => setOrderChoice(order.id)} /><span>{order.modality} · {order.description ?? 'Estudio'} · {orderTime(order.scheduled_at)} <small>({order.accession_number})</small></span></label>)}
        <label><input type="radio" name="wrong-patient-order" checked={orderChoice === null} onChange={() => setOrderChoice(null)} /><span>Sin orden {picked.open_orders.length ? '' : '(no tiene una abierta hoy)'} <small>· luego regístrale una en Órdenes para cobrarle</small></span></label>
      </fieldset>
      <label>¿Qué pasó?<textarea value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} placeholder={`Ej. Llamamos a ${study?.patient?.full_name ?? 'un paciente'} y entró ${picked.full_name}`} /></label>
      {error && <div className="inline-notice error" role="alert">{error}</div>}
      <div className="dialog-actions"><button className="secondary-action" onClick={() => { setPicked(undefined); setError(undefined); }}>Cancelar</button><button className="primary-action" disabled={!!busy} onClick={() => void move()}>{busy === 'move' ? 'Moviendo…' : `Sí, pasar a ${picked.full_name}`}</button></div>
    </div>}
    {!picked && error && <div className="inline-notice error" role="alert">{error}</div>}
  </div>;
}
