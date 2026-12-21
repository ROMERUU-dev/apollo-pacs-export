import type { FormEvent } from 'react';

/**
 * Fecha de nacimiento tecleada de corrido: "02041997" se ve como 02/04/1997
 * (día/mes/año), sin Tab entre día, mes y año. Campo no controlado para que
 * `form.reset()` lo limpie y se lea con FormData.
 */

/** Pone las diagonales mientras se teclea: "0204" → "02/04", "02041997" → "02/04/1997". */
export function maskBirthDate(value: string): string {
  const digits = value.replace(/\D/g, '').slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}

/** Convierte "02/04/1997" o "02041997" en "1997-04-02"; undefined si no es una fecha real. */
export function parseBirthDate(value: FormDataEntryValue | null | undefined): string | undefined {
  const digits = String(value ?? '').replace(/\D/g, '');
  if (digits.length !== 8) return undefined;
  const day = Number(digits.slice(0, 2)); const month = Number(digits.slice(2, 4)); const year = Number(digits.slice(4));
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return undefined;
  return `${digits.slice(4)}-${digits.slice(2, 4)}-${digits.slice(0, 2)}`;
}

/** Mensaje en español si la fecha no sirve; undefined si está bien. */
export function birthDateProblem(value: FormDataEntryValue | null | undefined, today = new Date()): string | undefined {
  const raw = String(value ?? '').trim();
  if (!raw) return 'Escribe la fecha de nacimiento (día, mes y año, p. ej. 02041997).';
  const digits = raw.replace(/\D/g, '');
  if (digits.length !== 8) return 'La fecha de nacimiento lleva 8 números: día (2), mes (2) y año (4). Ejemplo: 02041997.';
  const iso = parseBirthDate(raw);
  if (!iso) return `La fecha ${maskBirthDate(raw)} no existe. Revisa día y mes (día/mes/año).`;
  const localToday = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  if (iso > localToday) return 'La fecha de nacimiento no puede ser futura.';
  if (Number(iso.slice(0, 4)) < 1900) return 'Revisa el año de nacimiento: es anterior a 1900.';
  return undefined;
}

interface BirthDateFieldProps { name?: string; placeholder?: string; autoFocus?: boolean }

export function BirthDateField({ name = 'birth_date', placeholder = 'Nacimiento DD/MM/AAAA', autoFocus }: BirthDateFieldProps) {
  const onInput = (event: FormEvent<HTMLInputElement>) => {
    const input = event.currentTarget;
    const masked = maskBirthDate(input.value);
    if (masked !== input.value) input.value = masked;
  };
  return <input name={name} required inputMode="numeric" autoComplete="off" maxLength={10} placeholder={placeholder} aria-label="Fecha de nacimiento (día/mes/año)" title="Día, mes y año de corrido. Ejemplo: 02041997" onInput={onInput} autoFocus={autoFocus} />;
}
