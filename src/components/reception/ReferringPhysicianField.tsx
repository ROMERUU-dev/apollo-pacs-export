import { useEffect, useId, useMemo, useState } from 'react';
import { operationsApi, type ReferringPhysician } from '../../api/operations';

const fold = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

interface Props {
  /** Selected physician id, or '' for none (particular / walk-in). */
  value: string;
  onChange: (id: string) => void;
  /** When set, also renders a hidden input so uncontrolled forms (FormData) carry the id. */
  name?: string;
  disabled?: boolean;
}

/**
 * "Médico que refiere": type to search the referring-physician directory; if the name is not
 * there, add it on the spot (name plus optional WhatsApp/email) and it is selected right away.
 * Empty means the patient came on their own.
 */
export function ReferringPhysicianField({ value, onChange, name, disabled }: Props) {
  const listId = useId();
  const [physicians, setPhysicians] = useState<ReferringPhysician[]>([]);
  const [text, setText] = useState('');
  const [adding, setAdding] = useState(false);
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();

  useEffect(() => {
    let cancelled = false;
    operationsApi.referringPhysicians().then((rows) => { if (!cancelled) setPhysicians(rows); }).catch(() => { if (!cancelled) setPhysicians([]); });
    return () => { cancelled = true; };
  }, []);

  // Keep the text in sync when the parent resets or preselects the value.
  const selected = useMemo(() => physicians.find((p) => p.id === value), [physicians, value]);
  useEffect(() => {
    if (!value) { if (selected === undefined && text && physicians.some((p) => fold(p.full_name) === fold(text))) setText(''); return; }
    if (selected && fold(selected.full_name) !== fold(text)) setText(selected.full_name);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, selected]);

  function onType(next: string) {
    setText(next); setError(undefined);
    const match = physicians.find((p) => fold(p.full_name) === fold(next));
    onChange(match ? match.id : '');
    if (match) setAdding(false);
  }

  async function save() {
    const fullName = text.trim();
    if (fullName.length < 3) { setError('Escribe el nombre completo del médico.'); return; }
    setSaving(true); setError(undefined);
    try {
      const created = await operationsApi.createReferringPhysician({ full_name: fullName, phone: phone.trim() || null, email: email.trim() || null });
      setPhysicians((current) => [...current, created].sort((a, b) => a.full_name.localeCompare(b.full_name, 'es')));
      setText(created.full_name); onChange(created.id);
      setAdding(false); setPhone(''); setEmail('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo agregar el médico.');
    } finally { setSaving(false); }
  }

  const unmatched = text.trim().length > 0 && !value;
  return (
    <div className="referring-field">
      <label>
        Médico que refiere
        <input
          list={listId}
          value={text}
          disabled={disabled}
          onChange={(e) => onType(e.target.value)}
          placeholder="Buscar médico · vacío = particular"
          autoComplete="off"
          aria-label="Médico que refiere"
        />
      </label>
      <datalist id={listId}>
        {physicians.map((p) => <option key={p.id} value={p.full_name}>{p.specialty ?? ''}</option>)}
      </datalist>
      {name && <input type="hidden" name={name} value={value} />}
      {selected && <small className="referring-field__ok">✓ {selected.phone ? `WhatsApp ${selected.phone}` : 'Sin WhatsApp'}{selected.email ? ` · ${selected.email}` : ''}</small>}
      {unmatched && !adding && (
        <button type="button" className="referring-field__add" disabled={disabled} onClick={() => setAdding(true)}>
          ＋ Agregar «{text.trim()}» como médico nuevo
        </button>
      )}
      {adding && (
        <div className="referring-field__new">
          <input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" placeholder="WhatsApp del médico (opcional)" aria-label="WhatsApp del médico" />
          <input value={email} onChange={(e) => setEmail(e.target.value)} type="email" placeholder="Correo del médico (opcional)" aria-label="Correo del médico" />
          <div className="referring-field__actions">
            <button type="button" disabled={saving} onClick={() => void save()}>{saving ? 'Guardando…' : 'Guardar médico'}</button>
            <button type="button" className="text-button" onClick={() => setAdding(false)}>Cancelar</button>
          </div>
        </div>
      )}
      {error && <small className="referring-field__error">{error}</small>}
    </div>
  );
}
