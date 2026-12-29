import { Search } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { potentialDuplicateCandidates } from '../../api/client';
import { operationsApi, type Patient } from '../../api/operations';
import { MissingPhone } from './MissingPhone';
import { PhoneField, composePhone, phoneProblem } from './PhoneField';
import { ReferringPhysicianField, unresolvedPhysicianMessage } from './ReferringPhysicianField';
import { BirthDateField, birthDateProblem, parseBirthDate } from './BirthDateField';

type Mode = 'choice' | 'new' | 'existing';

const fullName = (patient: Patient) => [patient.first_name, patient.last_name, patient.second_last_name].filter(Boolean).join(' ');
const age = (birthDate: string) => Math.max(0, Math.floor((Date.now() - new Date(birthDate).getTime()) / 31_557_600_000));
const maskedPhone = (phone?: string) => phone ? `•••• ${phone.replace(/\D/g, '').slice(-4)}` : 'Sin teléfono';

interface Props {
  onClose: () => void;
  onSelect: (patient: Patient) => Promise<void>;
  /** Same value as the field in the quote panel: a last chance to fill it in while registering the patient. */
  referringPhysicianId: string;
  onReferringPhysicianChange: (id: string) => void;
  /** Name typed (but not picked or saved) in the quote panel. */
  referringPhysicianText?: string;
}

export function QuotePatientDialog({ onClose, onSelect, referringPhysicianId, onReferringPhysicianChange, referringPhysicianText = '' }: Props) {
  const [mode, setMode] = useState<Mode>('choice');
  const [search, setSearch] = useState('');
  const [results, setResults] = useState<Patient[]>([]);
  const [duplicates, setDuplicates] = useState<Patient[]>([]);
  const [pending, setPending] = useState<Record<string, unknown>>();
  /** Chosen, but with no phone on file: asked once before going on. */
  const [withoutPhone, setWithoutPhone] = useState<Patient>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [unresolvedPhysician, setUnresolvedPhysician] = useState(referringPhysicianText);

  useEffect(() => {
    if (mode !== 'existing' || search.trim().length < 2) { setResults([]); return; }
    const timer = window.setTimeout(() => {
      setBusy(true); setError('');
      operationsApi.patients(search.trim()).then(setResults).catch((e: Error) => setError(e.message)).finally(() => setBusy(false));
    }, 300);
    return () => window.clearTimeout(timer);
  }, [mode, search]);

  async function choose(patient: Patient, askPhone = true) {
    if (unresolvedPhysician) { setError(unresolvedPhysicianMessage(unresolvedPhysician)); return; }
    if (askPhone && !patient.phone) { setError(''); setWithoutPhone(patient); return; }
    setBusy(true); setError('');
    try { await onSelect(patient); } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo crear la cotización.'); setBusy(false); }
  }

  async function create(value: Record<string, unknown>, allow = false) {
    setBusy(true); setError('');
    try {
      const patient = await operationsApi.createPatient({ ...value, allow_potential_duplicate: allow });
      if (!patient.phone) { setDuplicates([]); setWithoutPhone(patient); setBusy(false); return; }
      await onSelect(patient);
    } catch (e) {
      // The server's duplicate check is wider than the pre-check (phone, e-mail): show its candidates too.
      const candidates = !allow ? potentialDuplicateCandidates<Patient>(e) : undefined;
      if (candidates?.length) { setPending(value); setDuplicates(candidates); } else setError(e instanceof Error ? e.message : 'No se pudo registrar al paciente.');
      setBusy(false);
    }
  }

  async function submitNew(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    const value = {
      first_name: String(data.first_name ?? '').trim().replace(/\s+/g, ' '),
      last_name: String(data.last_name ?? '').trim().replace(/\s+/g, ' '),
      second_last_name: String(data.second_last_name ?? '').trim().replace(/\s+/g, ' ') || null,
      birth_date: parseBirthDate(data.birth_date), sex: data.sex, phone: composePhone(data.phone_country, data.phone),
      email: String(data.email ?? '').trim() || null,
    };
    if (!value.first_name || !value.last_name) { setError('Completa nombre y apellido paterno.'); return; }
    const birthError = birthDateProblem(data.birth_date); if (birthError) { setError(birthError); return; }
    const phoneError = phoneProblem(data.phone_country, data.phone); if (phoneError) { setError(phoneError); return; }
    setBusy(true); setError('');
    try {
      const matches = await operationsApi.potentialDuplicates(value);
      if (matches.length) { setPending(value); setDuplicates(matches); setBusy(false); return; }
      await create(value);
    } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo validar al paciente.'); setBusy(false); }
  }

  const physicianField = (collapsible: boolean) => <ReferringPhysicianField collapsible={collapsible} value={referringPhysicianId} onChange={onReferringPhysicianChange} initialText={unresolvedPhysician} onUnresolvedChange={setUnresolvedPhysician} disabled={busy} />;

  return <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <section className="apollo-dialog" role="dialog" aria-modal="true" aria-labelledby="patient-dialog-title">
      <header><div><span className="panel-kicker">Cotización</span><h2 id="patient-dialog-title">Asociar paciente</h2></div><button className="icon-action" aria-label="Cerrar" onClick={onClose}>×</button></header>
      {error && <div className="inline-notice error">{error}</div>}
      {withoutPhone ? <MissingPhone patient={withoutPhone} disabled={busy} onSaved={(patient) => { setWithoutPhone(patient); void choose(patient, false); }} onSkip={() => void choose(withoutPhone, false)} /> : <>
      {mode === 'choice' && <div className="patient-choice"><button onClick={() => setMode('new')}><b>Nuevo paciente</b><span>Capturar sus datos</span></button><button onClick={() => setMode('existing')}><b>Paciente existente</b><span>Por nombre, expediente, teléfono o correo</span></button></div>}
      {mode === 'existing' && <><button className="dialog-back" onClick={() => setMode('choice')}>Volver</button><label className="search-box dialog-search"><Search size={16} aria-hidden="true" /><input autoFocus value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Nombre, expediente o teléfono" /></label>{physicianField(true)}{busy && <p className="dialog-state">Buscando…</p>} {!busy && search.length >= 2 && !results.length && <p className="dialog-state">No se encontraron pacientes.</p>}<div className="patient-results">{results.map((patient) => <button key={patient.id} onClick={() => void choose(patient)}><span><b>{fullName(patient)}</b><small>Exp. {patient.mrn} · {patient.birth_date} · {age(patient.birth_date)} años</small></span><span>{maskedPhone(patient.phone)} ›</span></button>)}</div></>}
      {mode === 'new' && !duplicates.length && <><button className="dialog-back" onClick={() => setMode('choice')}>Volver</button><form className="patient-form" onSubmit={submitNew}><label>Nombre(s)<input autoFocus name="first_name" required /></label><div className="field-pair"><label>Apellido paterno<input name="last_name" required /></label><label>Apellido materno<input name="second_last_name" /></label></div><div className="field-pair"><label>Fecha de nacimiento<BirthDateField placeholder="DD/MM/AAAA" /></label><label>Sexo biológico<select name="sex" required defaultValue=""><option value="" disabled>Selecciona</option><option value="female">Femenino</option><option value="male">Masculino</option></select></label></div><label>Teléfono<PhoneField placeholder="Número" /></label><label>Correo electrónico<input name="email" type="email" maxLength={254} /></label>{physicianField(false)}<p className="form-note">El número de expediente se asigna solo.</p><button className="primary-action" disabled={busy}>{busy ? 'Validando…' : 'Registrar y continuar'}</button></form></>}
      {!!duplicates.length && <div className="duplicate-warning"><h3>Ya hay pacientes parecidos.</h3><p>Revisa si es alguno de estos antes de crear otro.</p><div className="patient-results">{duplicates.map((patient) => <button key={patient.id} onClick={() => void choose(patient)}><span><b>{fullName(patient)}</b><small>Exp. {patient.mrn} · {patient.birth_date}</small></span><span>Usar este</span></button>)}</div><div className="dialog-actions"><button onClick={() => setDuplicates([])}>Revisar datos</button><button className="text-danger" disabled={busy} onClick={() => pending && void create(pending, true)}>Crear nuevo de todos modos</button></div></div>}
      </>}
    </section>
  </div>;
}
