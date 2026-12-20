import { useCallback, useEffect, useState } from 'react';
import { operationsApi, type Patient } from '../../api/operations';
import {
  typedName, unassignedStudiesApi,
  type AssignmentResult, type PatientSuggestion, type RecentAssignment, type UnassignedStudy,
} from '../../api/unassignedStudies';

const errorText = (error: unknown, fallback: string) => error instanceof Error ? error.message : fallback;
const fullName = (patient: Patient) => [patient.first_name, patient.middle_name, patient.last_name, patient.second_last_name].filter(Boolean).join(' ');
const ageFrom = (birthDate: string) => Math.max(0, Math.floor((Date.now() - new Date(`${birthDate}T12:00:00`).getTime()) / 31_557_600_000));
function when(study: UnassignedStudy): string {
  if (!study.study_date) return new Date(study.received_at).toLocaleString('es-MX', { dateStyle: 'medium', timeStyle: 'short' });
  const date = new Date(`${study.study_date}T12:00:00`).toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric' });
  return study.study_time ? `${date} · ${study.study_time.slice(0, 5)}` : date;
}
function matchLabel(score: number): { text: string; tone: 'high' | 'medium' | 'low' } {
  if (score >= 80) return { text: 'Coincidencia alta', tone: 'high' };
  if (score >= 50) return { text: 'Coincidencia media', tone: 'medium' };
  return { text: 'Coincidencia baja', tone: 'low' };
}

interface Undoable { studyId: string; message: string }

/**
 * Bandeja de Recepción para los estudios que el técnico capturó a mano en el equipo: llegan sin
 * paciente y aquí se unen al expediente correcto en un clic, con Deshacer a la mano.
 */
export function UnassignedStudiesTray({ onCountChange }: { onCountChange?: (count: number) => void }) {
  const [studies, setStudies] = useState<UnassignedStudy[]>([]);
  const [total, setTotal] = useState(0);
  const [recent, setRecent] = useState<RecentAssignment[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<string>();
  const [suggestions, setSuggestions] = useState<PatientSuggestion[]>();
  const [orderChoice, setOrderChoice] = useState<Record<string, string>>({});
  const [search, setSearch] = useState('');
  const [results, setResults] = useState<Patient[]>([]);
  const [searching, setSearching] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [undoable, setUndoable] = useState<Undoable>();

  const selected = studies.find((item) => item.id === selectedId);

  const load = useCallback(async (keepSelection?: string) => {
    setLoading(true);
    try {
      const [page, latest] = await Promise.all([unassignedStudiesApi.list(), unassignedStudiesApi.recent()]);
      setStudies(page.items); setTotal(page.total); setRecent(latest); onCountChange?.(page.total);
      setSelectedId((current) => {
        const wanted = keepSelection ?? current;
        return wanted && page.items.some((item) => item.id === wanted) ? wanted : page.items[0]?.id;
      });
      setError(undefined);
    } catch (e) { setError(errorText(e, 'No se pudo cargar la bandeja.')); } finally { setLoading(false); }
  }, [onCountChange]);
  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    setSuggestions(undefined); setSearch(''); setResults([]);
    if (!selectedId) return;
    let alive = true;
    unassignedStudiesApi.suggestions(selectedId)
      .then((items) => { if (alive) setSuggestions(items); })
      .catch((e) => { if (alive) { setSuggestions([]); setError(errorText(e, 'No se pudieron buscar sugerencias.')); } });
    return () => { alive = false; };
  }, [selectedId]);

  useEffect(() => {
    if (search.trim().length < 2) { setResults([]); return; }
    const timer = window.setTimeout(() => {
      setSearching(true);
      operationsApi.patients(search.trim()).then(setResults).catch((e) => setError(errorText(e, 'No se pudo buscar.'))).finally(() => setSearching(false));
    }, 300);
    return () => window.clearTimeout(timer);
  }, [search]);

  async function assign(patientId: string, orderId: string | null) {
    if (!selected) return;
    const study = selected;
    setBusy(true); setError(undefined);
    try {
      const result: AssignmentResult = await unassignedStudiesApi.assign(study.id, patientId, orderId);
      const where = orderId ? ' y a su orden' : '';
      setUndoable({ studyId: study.id, message: `Estudio unido a ${result.patient_name} (PatientID ${result.mrn})${where}.` });
      // Pasa solo al siguiente estudio para trabajar varios seguidos.
      const index = studies.findIndex((item) => item.id === study.id);
      const next = studies[index + 1] ?? studies[index - 1];
      await load(next?.id);
    } catch (e) { setError(errorText(e, 'No se pudo unir el estudio.')); } finally { setBusy(false); }
  }

  async function undo(studyId: string) {
    setBusy(true); setError(undefined);
    try {
      await unassignedStudiesApi.undo(studyId);
      setUndoable({ studyId: '', message: 'Listo, se deshizo. El estudio regresó a la bandeja.' });
      await load(studyId);
    } catch (e) { setError(errorText(e, 'No se pudo deshacer.')); } finally { setBusy(false); }
  }

  return <section className="unassigned-tray">
    <div className="table-tools">
      <div><h2>Estudios sin orden</h2><p>Llegaron del equipo sin paciente porque se capturaron a mano. Únelos al expediente correcto para que aparezcan en su historial y se puedan enviar.</p></div>
      <button className="secondary-action" disabled={loading} onClick={() => void load()}>Actualizar</button>
    </div>
    {error && <div className="inline-notice error" role="alert">{error}</div>}
    {undoable && <div className="inline-notice success unassigned-undo" role="status">
      <span>{undoable.message}</span>
      {undoable.studyId && <button className="secondary-action" disabled={busy} onClick={() => void undo(undoable.studyId)}>Deshacer</button>}
      <button className="icon-action" aria-label="Cerrar aviso" onClick={() => setUndoable(undefined)}>×</button>
    </div>}

    {!loading && !studies.length ? <div className="empty-table">No hay estudios sin orden. Todo lo que llegó de los equipos ya tiene paciente.</div> :
      <div className="unassigned-layout">
        <div className="unassigned-list" aria-label="Estudios sin orden">
          <small className="unassigned-count">{total} estudio{total === 1 ? '' : 's'} por unir</small>
          {studies.map((study) => <button key={study.id} className={study.id === selectedId ? 'unassigned-card selected' : 'unassigned-card'} onClick={() => setSelectedId(study.id)} aria-pressed={study.id === selectedId}>
            <span className="unassigned-card__top">{study.modalities.map((m) => <i className="modality-chip" key={m}>{m}</i>)}<small>{when(study)}</small></span>
            <strong>{typedName(study.source_patient_name)}</strong>
            <small>{study.description || 'Sin descripción'} · {study.instance_count} imagen{study.instance_count === 1 ? '' : 'es'}</small>
            {study.source_patient_identifier && <small className="mono">ID tecleado: {study.source_patient_identifier}</small>}
          </button>)}
        </div>

        {selected && <div className="unassigned-detail">
          <div className="unassigned-typed">
            <span className="panel-kicker">LO QUE SE TECLEÓ EN EL EQUIPO</span>
            <strong>{typedName(selected.source_patient_name)}</strong>
            <small>{selected.modalities.join(', ') || 'Sin modalidad'} · {when(selected)}{selected.source_patient_identifier ? ` · ID ${selected.source_patient_identifier}` : ''}{selected.accession_number ? ` · Accession ${selected.accession_number}` : ''}</small>
          </div>

          <h3>¿De quién es?</h3>
          {suggestions === undefined ? <div className="dialog-state">Buscando pacientes parecidos…</div> :
            !suggestions.length ? <div className="dialog-state">No encontramos a nadie parecido. Búscalo abajo por nombre o PatientID.</div> :
              <div className="suggestion-list">{suggestions.map((item) => {
                const label = matchLabel(item.score);
                const chosenOrder = orderChoice[item.patient_id] ?? item.open_orders[0]?.id ?? '';
                return <article className="suggestion-card" key={item.patient_id}>
                  <header>
                    <span><b>{item.full_name}</b><small>PatientID {item.mrn} · {ageFrom(item.birth_date)} años · nac. {item.birth_date}</small></span>
                    <i className={`match-pill ${label.tone}`}>{label.text}</i>
                  </header>
                  <ul className="suggestion-reasons">{item.reasons.map((reason) => <li key={reason}>{reason}</li>)}</ul>
                  {item.open_orders.length > 0 && <fieldset className="suggestion-orders">
                    <legend>Unir también a la orden</legend>
                    {item.open_orders.map((order) => <label key={order.id}><input type="radio" name={`order-${item.patient_id}`} checked={chosenOrder === order.id} onChange={() => setOrderChoice({ ...orderChoice, [item.patient_id]: order.id })} /> {order.modality} · {order.description ?? 'Estudio'} · {order.accession_number}{order.scheduled_at ? ` · ${new Date(order.scheduled_at).toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' })}` : ''}</label>)}
                    <label><input type="radio" name={`order-${item.patient_id}`} checked={chosenOrder === 'none'} onChange={() => setOrderChoice({ ...orderChoice, [item.patient_id]: 'none' })} /> Solo al expediente, sin orden</label>
                  </fieldset>}
                  <button className="primary-action" disabled={busy} onClick={() => void assign(item.patient_id, chosenOrder && chosenOrder !== 'none' ? chosenOrder : null)}>Unir a este paciente</button>
                </article>;
              })}</div>}

          <div className="unassigned-search">
            <label>¿No es ninguno? Busca al paciente<input className="dialog-search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Nombre, apellido o PatientID" /></label>
            {searching && <div className="dialog-state">Buscando…</div>}
            {!searching && search.trim().length >= 2 && !results.length && <div className="dialog-state">Sin resultados. Si es paciente nuevo, dalo de alta en Órdenes y regresa aquí.</div>}
            <div className="patient-results">{results.map((patient) => <button key={patient.id} disabled={busy} onClick={() => void assign(patient.id, null)}>
              <span><b>{fullName(patient)}</b><small>PatientID {patient.mrn} · nac. {patient.birth_date}</small></span><span>Unir a este paciente ›</span>
            </button>)}</div>
          </div>
        </div>}
      </div>}

    {recent.length > 0 && <section className="unassigned-recent">
      <h3>Unidos recientemente</h3>
      {recent.map((item) => <div className="unassigned-recent__row" key={item.event.id}>
        <span><b>{typedName(item.study.source_patient_name)}</b> → {item.patient_name} <small>PatientID {item.mrn} · {item.study.modalities.join(', ')} · por {item.event.actor} · {new Date(item.event.created_at).toLocaleString('es-MX', { dateStyle: 'short', timeStyle: 'short' })}</small></span>
        <button className="secondary-action" disabled={busy} onClick={() => void undo(item.study.id)}>Deshacer</button>
      </div>)}
    </section>}
  </section>;
}
