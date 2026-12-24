import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { operationsApi, type ReferringPhysician } from '../../api/operations';
import { foldName, physicianProblem } from './referringPhysicianInput';

interface Props {
  /** Selected physician id, or '' for none (particular / walk-in). */
  value: string;
  onChange: (id: string) => void;
  /** When set, also renders a hidden input so uncontrolled forms (FormData) carry the id. */
  name?: string;
  disabled?: boolean;
  /** Name typed in another copy of this field that is not in the directory yet. */
  initialText?: string;
  /** Reports a typed name that was neither picked nor saved ('' when there is none). */
  onUnresolvedChange?: (text: string) => void;
  /** Starts as an "Agregar médico" button, so the field does not compete with the main one of the dialog. */
  collapsible?: boolean;
}

export const unresolvedPhysicianMessage = (text: string) =>
  `«${text}» no está guardado. Elígelo de la lista, guárdalo como médico nuevo o borra el nombre.`;

/**
 * "Médico que refiere": type to search the referring-physician directory; if the name is not
 * there, add it on the spot (name plus optional WhatsApp/email) and it is selected right away.
 * Empty means the patient came on their own. A name that is neither picked nor saved blocks the
 * surrounding form, so the order never loses the physician silently.
 */
export function ReferringPhysicianField({ value, onChange, name, disabled, initialText = '', onUnresolvedChange, collapsible = false }: Props) {
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [physicians, setPhysicians] = useState<ReferringPhysician[]>([]);
  const [text, setText] = useState(value ? '' : initialText);
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();
  const [open, setOpen] = useState(false);

  // Also reloads when the value is a physician this copy does not know: another copy just added it.
  const known = !value || physicians.some((p) => p.id === value);
  useEffect(() => {
    let cancelled = false;
    operationsApi.referringPhysicians().then((rows) => { if (!cancelled) setPhysicians(rows); }).catch(() => undefined);
    return () => { cancelled = true; };
  }, [known]);

  // Keep the text in sync when the parent resets or preselects the value.
  const selected = useMemo(() => physicians.find((p) => p.id === value), [physicians, value]);
  useEffect(() => {
    if (!value) { if (text && physicians.some((p) => foldName(p.full_name) === foldName(text))) setText(''); return; }
    if (selected && foldName(selected.full_name) !== foldName(text)) setText(selected.full_name);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, selected]);

  const typed = text.trim();
  const unresolved = (adding && newName.trim()) || (value ? '' : typed);
  useEffect(() => {
    inputRef.current?.setCustomValidity(unresolved ? unresolvedPhysicianMessage(unresolved) : '');
    onUnresolvedChange?.(unresolved);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unresolved]);

  function pick(physician: ReferringPhysician) {
    setText(physician.full_name); onChange(physician.id); closeNew(); setOpen(false);
  }

  function onType(next: string) {
    // Stays open while typing: a name can match halfway through a longer one.
    setText(next); setError(undefined); setOpen(true);
    const match = physicians.find((p) => foldName(p.full_name) === foldName(next));
    onChange(match ? match.id : '');
    if (match) closeNew();
  }

  function openNew() {
    setNewName(value ? '' : typed); setError(undefined); setAdding(true);
  }

  function closeNew() {
    setAdding(false); setNewName(''); setPhone(''); setEmail(''); setError(undefined);
  }

  async function save() {
    if (saving) return;
    const existing = physicians.find((p) => foldName(p.full_name) === foldName(newName));
    if (existing) { pick(existing); return; }
    const problem = physicianProblem({ full_name: newName, phone, email });
    if (problem) { setError(problem); return; }
    setSaving(true); setError(undefined);
    try {
      const created = await operationsApi.createReferringPhysician({ full_name: newName.trim(), phone: phone.trim() || null, email: email.trim() || null });
      setPhysicians((current) => [...current, created].sort((a, b) => a.full_name.localeCompare(b.full_name, 'es')));
      pick(created);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo agregar el médico.');
    } finally { setSaving(false); }
  }

  // The field lives inside the patient and order forms: Enter here must save the physician, not submit them.
  function onNewKeyDown(event: KeyboardEvent) {
    if (event.key === 'Enter' && event.target instanceof HTMLInputElement) { event.preventDefault(); void save(); }
  }

  // A name that is neither picked nor saved keeps the field open, so it cannot be overlooked.
  if (collapsible && !open && !unresolved) {
    return (
      <div className="referring-field referring-field--closed">
        {value ? <>
          <span>Médico que refiere: <b>{selected?.full_name ?? '…'}</b></span>
          <button type="button" className="text-button" disabled={disabled} onClick={() => setOpen(true)}>Cambiar</button>
          <button type="button" className="text-button" disabled={disabled} onClick={() => { setText(''); onChange(''); }}>Quitar</button>
        </> : <button type="button" className="secondary-action" aria-expanded={false} disabled={disabled} onClick={() => setOpen(true)}>Agregar médico</button>}
      </div>
    );
  }

  return (
    <div className={collapsible ? 'referring-field referring-field--open' : 'referring-field'}>
      <label>
        Médico que refiere
        <input
          ref={inputRef}
          autoFocus={collapsible && open}
          list={listId}
          value={text}
          disabled={disabled}
          onChange={(e) => onType(e.target.value)}
          placeholder="Buscar médico (vacío si es particular)"
          autoComplete="off"
          aria-label="Médico que refiere"
        />
      </label>
      <datalist id={listId}>
        {physicians.map((p) => <option key={p.id} value={p.full_name}>{p.specialty ?? ''}</option>)}
      </datalist>
      {name && <input type="hidden" name={name} value={value} />}
      {selected && <small className="referring-field__ok">{selected.phone ? `WhatsApp ${selected.phone}` : 'Sin WhatsApp'}{selected.email ? ` · ${selected.email}` : ''}</small>}
      {!adding && (
        <button type="button" className="referring-field__add" disabled={disabled} onClick={openNew}>
          {typed && !value ? `Agregar «${typed}» como médico nuevo` : 'Médico nuevo'}
        </button>
      )}
      {adding && (
        <div className="referring-field__new" onKeyDown={onNewKeyDown}>
          <input autoFocus value={newName} onChange={(e) => setNewName(e.target.value)} maxLength={160} placeholder="Nombre completo, ej. Dra. Ana Pérez" aria-label="Nombre del médico nuevo" />
          <input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" maxLength={32} placeholder="WhatsApp del médico (opcional)" aria-label="WhatsApp del médico" />
          <input value={email} onChange={(e) => setEmail(e.target.value)} inputMode="email" maxLength={254} placeholder="Correo del médico (opcional)" aria-label="Correo del médico" />
          <div className="referring-field__actions">
            <button type="button" disabled={saving} onClick={() => void save()}>{saving ? 'Guardando…' : 'Guardar médico'}</button>
            <button type="button" className="text-button" onClick={closeNew}>Cancelar</button>
          </div>
        </div>
      )}
      {error && <small className="referring-field__error">{error}</small>}
      {collapsible && !adding && !unresolved && <button type="button" className="text-button referring-field__close" onClick={() => setOpen(false)}>{value ? 'Listo' : 'Cerrar'}</button>}
    </div>
  );
}
