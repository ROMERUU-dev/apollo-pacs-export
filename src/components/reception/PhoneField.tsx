import { useEffect, useRef, useState } from 'react';

/**
 * Teléfono con clave de país para pacientes extranjeros.
 *
 * Es un campo no controlado (select + input con nombre) para que `form.reset()`
 * lo regrese a México y se lea con FormData como el resto del formulario.
 * México se guarda como siempre (10 dígitos, sin +52) para no romper la búsqueda
 * ni la detección de duplicados de los pacientes ya registrados. Cada país
 * valida su número de dígitos antes de registrar.
 */
/**
 * digits: largos válidos del número nacional (sin clave de país).
 * trunk0: el país marca un 0 delante dentro del país; se quita al guardar.
 */
export interface PhoneCountry { code: string; dial: string; name: string; flag: string; digits: number[]; trunk0?: boolean }

export const OTHER_COUNTRY = 'OTRO';

const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, index) => from + index);

export const PHONE_COUNTRIES: PhoneCountry[] = [
  { code: 'MX', dial: '52', name: 'México', flag: '🇲🇽', digits: [10] },
  { code: 'US', dial: '1', name: 'Estados Unidos', flag: '🇺🇸', digits: [10] },
  { code: 'CA', dial: '1', name: 'Canadá', flag: '🇨🇦', digits: [10] },
  { code: 'GT', dial: '502', name: 'Guatemala', flag: '🇬🇹', digits: [8] },
  { code: 'SV', dial: '503', name: 'El Salvador', flag: '🇸🇻', digits: [8] },
  { code: 'HN', dial: '504', name: 'Honduras', flag: '🇭🇳', digits: [8] },
  { code: 'NI', dial: '505', name: 'Nicaragua', flag: '🇳🇮', digits: [8] },
  { code: 'CR', dial: '506', name: 'Costa Rica', flag: '🇨🇷', digits: [8] },
  { code: 'PA', dial: '507', name: 'Panamá', flag: '🇵🇦', digits: [7, 8] },
  { code: 'CU', dial: '53', name: 'Cuba', flag: '🇨🇺', digits: [8] },
  { code: 'DO', dial: '1', name: 'República Dominicana', flag: '🇩🇴', digits: [10] },
  { code: 'CO', dial: '57', name: 'Colombia', flag: '🇨🇴', digits: [10] },
  { code: 'VE', dial: '58', name: 'Venezuela', flag: '🇻🇪', digits: [10], trunk0: true },
  { code: 'EC', dial: '593', name: 'Ecuador', flag: '🇪🇨', digits: [8, 9], trunk0: true },
  { code: 'PE', dial: '51', name: 'Perú', flag: '🇵🇪', digits: [8, 9] },
  { code: 'BR', dial: '55', name: 'Brasil', flag: '🇧🇷', digits: [10, 11], trunk0: true },
  { code: 'AR', dial: '54', name: 'Argentina', flag: '🇦🇷', digits: [10, 11], trunk0: true },
  { code: 'CL', dial: '56', name: 'Chile', flag: '🇨🇱', digits: [9] },
  { code: 'ES', dial: '34', name: 'España', flag: '🇪🇸', digits: [9] },
  { code: 'GB', dial: '44', name: 'Reino Unido', flag: '🇬🇧', digits: [10], trunk0: true },
  { code: 'FR', dial: '33', name: 'Francia', flag: '🇫🇷', digits: [9], trunk0: true },
  { code: 'DE', dial: '49', name: 'Alemania', flag: '🇩🇪', digits: range(7, 12), trunk0: true },
  { code: 'IT', dial: '39', name: 'Italia', flag: '🇮🇹', digits: range(6, 11) },
  { code: 'CN', dial: '86', name: 'China', flag: '🇨🇳', digits: [10, 11], trunk0: true },
  { code: 'JP', dial: '81', name: 'Japón', flag: '🇯🇵', digits: [9, 10], trunk0: true },
  { code: 'KR', dial: '82', name: 'Corea del Sur', flag: '🇰🇷', digits: [9, 10], trunk0: true },
  { code: 'IN', dial: '91', name: 'India', flag: '🇮🇳', digits: [10], trunk0: true },
];

const countryByCode = new Map(PHONE_COUNTRIES.map((country) => [country.code, country]));

/** Dígitos del número nacional: sin +clave repetida ni 0 de larga distancia. */
function nationalDigits(country: PhoneCountry, raw: string): string {
  let digits = raw.replace(/\D/g, '');
  const typedCode = raw.trim().startsWith('+') || raw.trim().startsWith('00');
  if (raw.trim().startsWith('00')) digits = digits.slice(2);
  if (digits.startsWith(country.dial) && (typedCode || !country.digits.includes(digits.length))) {
    const rest = digits.slice(country.dial.length);
    if (country.digits.includes(rest.length) || (country.trunk0 && rest.startsWith('0') && country.digits.includes(rest.length - 1))) digits = rest;
  }
  if (country.trunk0 && digits.startsWith('0') && !country.digits.includes(digits.length)) digits = digits.slice(1);
  return digits;
}

function describeLengths(lengths: number[]): string {
  if (lengths.length === 1) return `${lengths[0]}`;
  const min = Math.min(...lengths); const max = Math.max(...lengths);
  return max - min + 1 === lengths.length ? `de ${min} a ${max}` : lengths.join(' u ');
}

/**
 * Une la clave de país y el número en el texto que se guarda.
 * México: "6381234567" (10 dígitos, como los pacientes ya registrados).
 * Otro país: "+1 6025551234". "Otro": "+61412345678".
 * Usar después de phoneProblem().
 */
export function composePhone(countryCode: FormDataEntryValue | null | undefined, number: FormDataEntryValue | null | undefined): string | null {
  const raw = String(number ?? '').trim();
  if (!raw) return null;
  const code = String(countryCode ?? 'MX');
  if (code === OTHER_COUNTRY) {
    const digits = raw.replace(/\D/g, '');
    return digits ? `+${digits.startsWith('00') ? digits.slice(2) : digits}` : null;
  }
  const country = countryByCode.get(code) ?? countryByCode.get('MX')!;
  const digits = nationalDigits(country, raw);
  if (!digits) return null;
  return country.code === 'MX' ? digits : `+${country.dial} ${digits}`;
}

/** Mensaje en español si el número no tiene los dígitos que usa ese país; undefined si está bien. */
export function phoneProblem(countryCode: FormDataEntryValue | null | undefined, number: FormDataEntryValue | null | undefined): string | undefined {
  const raw = String(number ?? '').trim();
  if (!raw) return undefined;
  if (/[a-zA-Z]/.test(raw)) return 'El teléfono solo puede llevar números.';
  const code = String(countryCode ?? 'MX');
  if (code === OTHER_COUNTRY) {
    const digits = raw.replace(/\D/g, '').replace(/^00/, '');
    if (!raw.startsWith('+') && !raw.startsWith('00')) return 'Con "Otro país" escribe el número completo empezando con + y su clave.';
    return digits.length >= 8 && digits.length <= 15 ? undefined : `El teléfono tiene ${digits.length} dígitos; con su clave debe tener de 8 a 15.`;
  }
  const country = countryByCode.get(code) ?? countryByCode.get('MX')!;
  const digits = nationalDigits(country, raw);
  if (country.digits.includes(digits.length)) return undefined;
  const expected = describeLengths(country.digits);
  const side = digits.length < Math.min(...country.digits) ? 'le faltan dígitos' : 'le sobran dígitos';
  return `El teléfono de ${country.name} debe tener ${expected} dígitos (sin la clave +${country.dial}). Escribiste ${digits.length}: ${side}.`;
}

/**
 * Lo contrario de composePhone: separa un teléfono guardado en país + número para editarlo.
 * Sin "+" es de México (como siempre se guardó); "+1" se toma como Estados Unidos.
 */
export function splitPhone(stored: string | null | undefined): { country: string; number: string } {
  const raw = String(stored ?? '').trim();
  if (!raw.startsWith('+')) return { country: 'MX', number: raw };
  const digits = raw.replace(/\D/g, '');
  const spaced = raw.match(/^\+(\d{1,4})\s+(.+)$/);
  const candidates = PHONE_COUNTRIES.filter((country) => spaced ? spaced[1] === country.dial : digits.startsWith(country.dial))
    .sort((a, b) => b.dial.length - a.dial.length || (a.code === 'US' ? -1 : b.code === 'US' ? 1 : 0));
  const country = candidates[0];
  if (!country) return { country: OTHER_COUNTRY, number: raw };
  if (country.code === 'MX') return { country: 'MX', number: digits.slice(country.dial.length) };
  return { country: country.code, number: spaced ? spaced[2] : digits.slice(country.dial.length) };
}

interface PhoneFieldProps { countryName?: string; numberName?: string; placeholder?: string; label?: string; defaultPhone?: string | null }

/** Texto de ayuda con los dígitos esperados, p. ej. "10 dígitos". */
export function phoneDigitsHint(countryCode: string): string {
  if (countryCode === OTHER_COUNTRY) return '+clave y número';
  const country = countryByCode.get(countryCode) ?? countryByCode.get('MX')!;
  return `${describeLengths(country.digits)} dígitos`;
}

export function PhoneField({ countryName = 'phone_country', numberName = 'phone', placeholder = 'Celular (WhatsApp)', label, defaultPhone }: PhoneFieldProps) {
  const initial = splitPhone(defaultPhone);
  const [country, setCountry] = useState(initial.country);
  const selectRef = useRef<HTMLSelectElement>(null);
  useEffect(() => {
    // form.reset() regresa el select a su valor inicial; que la ayuda también regrese.
    const form = selectRef.current?.form;
    if (!form) return undefined;
    const onReset = () => setCountry(initial.country);
    form.addEventListener('reset', onReset);
    return () => form.removeEventListener('reset', onReset);
  }, []);
  return (
    <div className="phone-field" role="group" aria-label={label ?? 'Teléfono'}>
      <select ref={selectRef} name={countryName} defaultValue={initial.country} aria-label="Clave de país" onChange={(event) => setCountry(event.target.value)}>
        {PHONE_COUNTRIES.map((item) => <option key={item.code} value={item.code}>{item.flag} +{item.dial} {item.name}</option>)}
        <option value={OTHER_COUNTRY}>🌐 Otro país (escribir +clave)</option>
      </select>
      <input name={numberName} inputMode="tel" maxLength={24} placeholder={`${placeholder} · ${phoneDigitsHint(country)}`} aria-label={label ?? 'Teléfono'} defaultValue={initial.number} />
    </div>
  );
}
