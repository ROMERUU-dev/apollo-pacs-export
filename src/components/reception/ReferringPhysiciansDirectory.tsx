import { Search } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { operationsApi, type ReferringPhysician, type ReferringPhysicianInput } from '../../api/operations';
import { useAutoDismissNotice } from '../../hooks/useAutoDismissNotice';
import { foldName, physicianProblem } from './referringPhysicianInput';

const problemText = (error: unknown) => error instanceof Error ? error.message : 'No se pudo completar la operación.';
const byName = (a: ReferringPhysician, b: ReferringPhysician) => a.full_name.localeCompare(b.full_name, 'es');

/** Recepción → Médicos referentes: see, add, edit, deactivate and reactivate the directory. */
export function ReferringPhysiciansDirectory() {
  const [physicians, setPhysicians] = useState<ReferringPhysician[]>();
  const [search, setSearch] = useState('');
  const [showInactive, setShowInactive] = useState(false);
  const [editing, setEditing] = useState<ReferringPhysician | 'new'>();
  const [notice, setNotice] = useAutoDismissNotice();
  const [error, setError] = useState('');

  async function load() {
    try {
      const [active, inactive] = await Promise.all([operationsApi.referringPhysicians(), operationsApi.inactiveReferringPhysicians()]);
      setPhysicians([...active, ...inactive].sort(byName)); setError('');
    } catch (e) { setError(problemText(e)); }
  }
  useEffect(() => { void load(); }, []);

  const words = foldName(search).split(' ').filter(Boolean);
  const digits = search.replace(/\D/g, '');
  const matches = (item: ReferringPhysician) => {
    const haystack = foldName(`${item.full_name} ${item.specialty ?? ''} ${item.email ?? ''}`);
    return words.every((word) => haystack.includes(word)) || (digits.length >= 3 && (item.phone ?? '').includes(digits));
  };
  const visible = (physicians ?? []).filter((item) => (showInactive || item.is_active) && matches(item));
  const activeCount = (physicians ?? []).filter((item) => item.is_active).length;
  const inactiveCount = (physicians ?? []).length - activeCount;

  return <section className="table-screen">
    <div className="table-tools">
      <div><h2>Médicos referentes</h2><p>{physicians ? `${activeCount} activos${inactiveCount ? ` · ${inactiveCount} dados de baja` : ''}` : 'Quienes mandan pacientes'}</p></div>
      <button className="secondary-action" onClick={() => setEditing('new')}>Médico nuevo</button>
    </div>
    <div className="physician-filters">
      <label className="search-box"><Search size={16} aria-hidden="true" /><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar por nombre, especialidad, teléfono o correo" aria-label="Buscar médico referente" /></label>
      {inactiveCount > 0 && <label className="checkbox-row"><input type="checkbox" checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} /> Mostrar dados de baja</label>}
    </div>
    {notice && <div className="inline-notice success">{notice}</div>}
    {error && <div className="inline-notice error">{error} <button className="row-action" onClick={() => void load()}>Reintentar</button></div>}
    {!physicians && !error && <p className="dialog-state">Cargando…</p>}
    {physicians && !visible.length && <p className="dialog-state">{search.trim() ? 'Ningún médico coincide con la búsqueda.' : 'Todavía no hay médicos registrados.'}</p>}
    {visible.length > 0 && <div className="dense-table physician-table">
      <div className="dense-row dense-head"><span>Nombre</span><span>WhatsApp</span><span>Correo</span><span /></div>
      {visible.map((item) => <div className={`dense-row${item.is_active ? '' : ' is-inactive'}`} key={item.id}>
        <span><b>{item.full_name}</b><small>{[item.kind === 'institution' ? 'Institución' : item.specialty, item.is_active ? '' : 'Dado de baja'].filter(Boolean).join(' · ')}</small></span>
        <span>{item.phone || '—'}</span><span>{item.email || '—'}</span>
        <button className="row-action" aria-label={`Editar ${item.full_name}`} onClick={() => setEditing(item)}>Editar</button>
      </div>)}
    </div>}
    {editing && <PhysicianDialog
      physician={editing === 'new' ? undefined : editing}
      others={(physicians ?? []).filter((item) => editing === 'new' || item.id !== editing.id)}
      onClose={() => setEditing(undefined)}
      onSaved={async (message) => { setEditing(undefined); setNotice(message); await load(); }}
    />}
  </section>;
}

function PhysicianDialog({ physician, others, onClose, onSaved }: {
  physician?: ReferringPhysician; others: ReferringPhysician[]; onClose: () => void; onSaved: (message: string) => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [confirming, setConfirming] = useState(false);

  async function run(work: () => Promise<unknown>, message: string) {
    setBusy(true); setError('');
    try { await work(); } catch (e) { setError(problemText(e)); setBusy(false); return; }
    await onSaved(message);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const text = (key: string) => String(data.get(key) ?? '').trim().replace(/\s+/g, ' ');
    const value: ReferringPhysicianInput = {
      full_name: text('full_name'), kind: text('kind') === 'institution' ? 'institution' : 'physician',
      specialty: text('specialty') || null, phone: text('phone') || null, email: text('email') || null,
      notes: String(data.get('notes') ?? '').trim() || null, is_active: physician?.is_active ?? true,
    };
    const problem = physicianProblem({ full_name: value.full_name, phone: value.phone ?? '', email: value.email ?? '' });
    if (problem) { setError(problem); return; }
    const twin = others.find((item) => foldName(item.full_name) === foldName(value.full_name));
    if (twin) { setError(`${twin.full_name} ya está en la lista${twin.is_active ? '' : ' (dado de baja, puedes reactivarlo)'}.`); return; }
    void run(
      () => physician ? operationsApi.updateReferringPhysician(physician.id, value) : operationsApi.createReferringPhysician(value),
      physician ? 'Datos del médico actualizados.' : 'Médico agregado.',
    );
  }

  function reactivate(item: ReferringPhysician) {
    const { full_name, kind, specialty, phone, email, notes } = item;
    void run(() => operationsApi.updateReferringPhysician(item.id, { full_name, kind, specialty, phone, email, notes, is_active: true }), 'Médico reactivado.');
  }

  return <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <section className="apollo-dialog" role="dialog" aria-modal="true" aria-labelledby="physician-dialog-title">
      <header><div><span className="panel-kicker">Médico referente</span><h2 id="physician-dialog-title">{physician ? 'Editar médico' : 'Médico nuevo'}</h2></div><button className="icon-action" aria-label="Cerrar" onClick={onClose}>×</button></header>
      {error && <div className="inline-notice error">{error}</div>}
      <form className="patient-form" onSubmit={submit}>
        <label>Nombre completo<input autoFocus name="full_name" required maxLength={160} defaultValue={physician?.full_name ?? ''} placeholder="Ej. Dra. Ana Pérez" /></label>
        <div className="field-pair">
          <label>Tipo<select name="kind" defaultValue={physician?.kind ?? 'physician'}><option value="physician">Médico</option><option value="institution">Institución</option></select></label>
          <label>Especialidad<input name="specialty" maxLength={120} defaultValue={physician?.specialty ?? ''} /></label>
        </div>
        <div className="field-pair">
          <label>WhatsApp<input name="phone" inputMode="tel" maxLength={32} defaultValue={physician?.phone ?? ''} /></label>
          <label>Correo<input name="email" inputMode="email" maxLength={254} defaultValue={physician?.email ?? ''} /></label>
        </div>
        <label>Notas<textarea name="notes" maxLength={2000} rows={2} defaultValue={physician?.notes ?? ''} /></label>
        <button className="primary-action" disabled={busy}>{busy ? 'Guardando…' : 'Guardar'}</button>
      </form>
      {physician?.is_active && !confirming && <button className="text-danger physician-deactivate" disabled={busy} onClick={() => setConfirming(true)}>Dar de baja</button>}
      {physician?.is_active && confirming && <div className="duplicate-warning physician-deactivate">
        <p>Ya no saldrá al registrar pacientes. Sus órdenes anteriores no cambian y puedes reactivarlo después.{physician.kind === 'institution' ? ' Los estudios nuevos dejarán de llegar al portal de esta institución.' : ''}</p>
        <div className="dialog-actions"><button disabled={busy} onClick={() => setConfirming(false)}>No, dejarlo</button><button className="text-danger" disabled={busy} onClick={() => void run(() => operationsApi.deactivateReferringPhysician(physician.id), 'Médico dado de baja.')}>Sí, dar de baja</button></div>
      </div>}
      {physician && !physician.is_active && <button className="secondary-action physician-deactivate" disabled={busy} onClick={() => reactivate(physician)}>Reactivar</button>}
    </section>
  </div>;
}
