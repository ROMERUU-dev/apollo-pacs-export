import { useCallback, useEffect, useState } from 'react';
import { getStudies, type StudySummary } from '../../api/studies';
import { StudyDeliveryDialog } from '../studies/StudyDeliveryDialog';

const when = (value?: string) => value ? new Date(value).toLocaleString('es-MX', { dateStyle: 'medium', timeStyle: 'short' }) : 'Sin fecha';

/**
 * Pestaña "Resultados": estudios recientes con su paciente para mandarle el enlace,
 * enseñarle el QR o reenviarlo desde el WhatsApp de recepción.
 */
export function ResultsDeliveryTab() {
  const [search, setSearch] = useState('');
  const [items, setItems] = useState<StudySummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState<StudySummary>();

  const load = useCallback((term: string) => {
    setLoading(true); setError('');
    getStudies({ page: 1, pageSize: 50, search: term })
      .then((page) => setItems(page.items))
      .catch((requestError: Error) => setError(requestError.message))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => load(search), search ? 300 : 0);
    return () => window.clearTimeout(timer);
  }, [search, load]);

  // Sin paciente ligado (patient_id vacío) no hay a quién mandar: esos van en la bandeja de sueltos.
  const linked = items.filter((study) => study.patientId !== 'unreconciled' && study.patientId !== study.medicalRecordNumber);

  return <section className="table-screen">
    <div className="table-tools"><div><h2>Resultados</h2><p>Manda el enlace al WhatsApp del paciente, enséñale el QR o reenvíalo desde el WhatsApp de recepción.</p></div>
      <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar paciente, estudio o accession" aria-label="Buscar estudio" />
      <button className="secondary-action" onClick={() => load(search)}>Actualizar</button></div>
    {error && <div className="inline-notice error">{error}</div>}
    <section className="dense-table">
      <div className="dense-row dense-head results-row"><span>FECHA</span><span>PACIENTE</span><span>ESTUDIO</span><span>ACCESSION</span><span>ACCIÓN</span></div>
      {linked.map((study) => <div className="dense-row results-row" key={study.id}>
        <span>{when(study.performedAt)}</span>
        <span><b>{study.patientName}</b><small>{study.medicalRecordNumber}</small></span>
        <span>{study.modality ? `${study.modality} · ` : ''}{study.description}</span>
        <span>{study.accessionNumber ?? '—'}</span>
        <span><button className="secondary-action" onClick={() => setSelected(study)}>Entregar</button></span>
      </div>)}
      {!loading && !linked.length && <p className="empty-state">{search ? 'Ningún estudio coincide con la búsqueda.' : 'Sin estudios recientes con paciente.'}</p>}
      {loading && <p className="empty-state">Cargando estudios…</p>}
    </section>
    {selected && <StudyDeliveryDialog studyId={selected.id} patientName={selected.patientName} studyLabel={`${selected.modality ? `${selected.modality} · ` : ''}${selected.description} · ${when(selected.performedAt)}`} onClose={() => setSelected(undefined)} />}
  </section>;
}
