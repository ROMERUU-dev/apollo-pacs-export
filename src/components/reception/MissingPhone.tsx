import { useRef, useState } from 'react';
import { operationsApi, type Patient } from '../../api/operations';
import { PhoneField, composePhone, phoneProblem } from './PhoneField';

interface Props {
  patient: Patient;
  disabled?: boolean;
  /** The patient with the phone already saved in the record. */
  onSaved: (patient: Patient) => void;
  /** Without it there is no way to go on without the phone from here. */
  onSkip?: () => void;
}

/**
 * Pide el teléfono que falta en el expediente. Sin él no sale el aviso de WhatsApp
 * ni el bot reconoce al paciente. No es un <form> para poder ir dentro de otro.
 */
export function MissingPhone({ patient, disabled, onSaved, onSkip }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function save() {
    const country = box.current?.querySelector<HTMLSelectElement>('select')?.value;
    const number = box.current?.querySelector<HTMLInputElement>('input')?.value;
    const phone = composePhone(country, number);
    const problem = phone ? phoneProblem(country, number) : 'Escribe el teléfono.';
    if (problem) { setError(problem); return; }
    setBusy(true); setError('');
    try { onSaved(await operationsApi.updatePatientPhone(patient.id, phone)); }
    catch (e) { setError(e instanceof Error ? e.message : 'No se pudo guardar el teléfono.'); }
    finally { setBusy(false); }
  }

  return <div className="missing-phone" ref={box} role="group" aria-label="Falta el teléfono">
    <b>{patient.first_name} no tiene teléfono</b>
    <p>Sin teléfono no le llegan sus resultados por WhatsApp.</p>
    <PhoneField countryName="missing_phone_country" numberName="missing_phone" label="Teléfono del paciente" />
    {error && <div className="inline-notice error" role="alert">{error}</div>}
    <div className="dialog-actions">
      {onSkip && <button type="button" disabled={busy || disabled} onClick={onSkip}>Continuar sin teléfono</button>}
      <button type="button" className="primary-action" disabled={busy || disabled} onClick={() => void save()}>{busy ? 'Guardando…' : 'Guardar teléfono'}</button>
    </div>
  </div>;
}
