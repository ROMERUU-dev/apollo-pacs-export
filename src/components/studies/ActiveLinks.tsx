import { useCallback, useEffect, useState } from 'react';
import { operationsApi, type PatientLink } from '../../api/operations';
import { linkOrigin } from '../../domain/resultsDelivery';

const shortDate = (value: string) => new Date(value).toLocaleString('es-MX', { timeZone: 'America/Hermosillo', dateStyle: 'medium', timeStyle: 'short' });
const VISIBLE = 5;

/** Enlaces del paciente que todavía abren, con botón para anular uno o todos. */
export function ActiveLinks({ patientId, version, onClosed }: { patientId: string; version: number; onClosed: () => void }) {
  const [links, setLinks] = useState<PatientLink[]>();
  const [asking, setAsking] = useState<string>();
  const [showAll, setShowAll] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    try { setLinks(await operationsApi.patientLinks(patientId)); setError(''); } catch { setError('No se pudieron consultar los enlaces.'); }
  }, [patientId]);
  useEffect(() => { void load(); }, [load, version]);

  async function close(target: string) {
    setBusy(true); setError(''); setNotice('');
    try {
      await (target === 'all' ? operationsApi.closePatientLinks(patientId) : operationsApi.closePatientLink(patientId, target));
      onClosed();
      setNotice(target === 'all' ? 'Se anularon todos los enlaces.' : 'Enlace anulado. Ya no abre.');
      await load();
    } catch {
      setError('No se pudo anular. Inténtalo de nuevo.');
    } finally { setAsking(undefined); setBusy(false); }
  }

  const confirm = (target: string, question: string) => <div className="active-links-confirm" role="alertdialog" aria-label={question}>
    <span>{question}</span>
    <button type="button" disabled={busy} onClick={() => setAsking(undefined)}>No</button>
    <button type="button" className="danger" disabled={busy} onClick={() => void close(target)}>Sí, anular</button>
  </div>;

  const shown = showAll ? links : links?.slice(0, VISIBLE);
  return <section className="active-links" aria-label="Enlaces activos">
    <div className="active-links-head"><b>Enlaces activos{links?.length ? ` (${links.length})` : ''}</b>
      {(links?.length ?? 0) > 1 && asking !== 'all' && <button type="button" disabled={busy} onClick={() => { setNotice(''); setAsking('all'); }}>Anular todos</button>}
    </div>
    {asking === 'all' && confirm('all', '¿Anular todos? Nadie podrá entrar con ellos.')}
    {shown?.map((link) => <div className="active-link" key={link.id}>
      <div><b>{linkOrigin(link)}</b><small>{shortDate(link.created_at)} · {link.last_opened_at ? `Abierto el ${shortDate(link.last_opened_at)}` : 'Sin abrir'}</small></div>
      {asking === link.id ? confirm(link.id, '¿Anular este enlace?') : <button type="button" disabled={busy} onClick={() => { setNotice(''); setAsking(link.id); }}>Anular</button>}
    </div>)}
    {!showAll && (links?.length ?? 0) > VISIBLE && <button type="button" className="active-links-more" onClick={() => setShowAll(true)}>Ver los {links!.length}</button>}
    {links && !links.length && !notice && <p>Este paciente no tiene enlaces activos.</p>}
    {error && <p className="text-danger" role="alert">{error}</p>}{notice && <p role="status">{notice}</p>}
  </section>;
}
