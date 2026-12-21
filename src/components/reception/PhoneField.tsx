/**
 * Teléfono con clave de país para pacientes extranjeros.
 *
 * Es un campo no controlado (select + input con nombre) para que `form.reset()`
 * lo regrese a México y se lea con FormData como el resto del formulario.
 * México se guarda igual que siempre (solo el número, sin +52) para no romper
 * la búsqueda ni la detección de duplicados de los pacientes ya registrados.
 */
export interface PhoneCountry { code: string; dial: string; name: string; flag: string }

export const OTHER_COUNTRY = 'OTRO';

export const PHONE_COUNTRIES: PhoneCountry[] = [
  { code: 'MX', dial: '52', name: 'México', flag: '🇲🇽' },
  { code: 'US', dial: '1', name: 'Estados Unidos', flag: '🇺🇸' },
  { code: 'CA', dial: '1', name: 'Canadá', flag: '🇨🇦' },
  { code: 'GT', dial: '502', name: 'Guatemala', flag: '🇬🇹' },
  { code: 'SV', dial: '503', name: 'El Salvador', flag: '🇸🇻' },
  { code: 'HN', dial: '504', name: 'Honduras', flag: '🇭🇳' },
  { code: 'NI', dial: '505', name: 'Nicaragua', flag: '🇳🇮' },
  { code: 'CR', dial: '506', name: 'Costa Rica', flag: '🇨🇷' },
  { code: 'PA', dial: '507', name: 'Panamá', flag: '🇵🇦' },
  { code: 'CU', dial: '53', name: 'Cuba', flag: '🇨🇺' },
  { code: 'DO', dial: '1', name: 'República Dominicana', flag: '🇩🇴' },
  { code: 'CO', dial: '57', name: 'Colombia', flag: '🇨🇴' },
  { code: 'VE', dial: '58', name: 'Venezuela', flag: '🇻🇪' },
  { code: 'EC', dial: '593', name: 'Ecuador', flag: '🇪🇨' },
  { code: 'PE', dial: '51', name: 'Perú', flag: '🇵🇪' },
  { code: 'BR', dial: '55', name: 'Brasil', flag: '🇧🇷' },
  { code: 'AR', dial: '54', name: 'Argentina', flag: '🇦🇷' },
  { code: 'CL', dial: '56', name: 'Chile', flag: '🇨🇱' },
  { code: 'ES', dial: '34', name: 'España', flag: '🇪🇸' },
  { code: 'GB', dial: '44', name: 'Reino Unido', flag: '🇬🇧' },
  { code: 'FR', dial: '33', name: 'Francia', flag: '🇫🇷' },
  { code: 'DE', dial: '49', name: 'Alemania', flag: '🇩🇪' },
  { code: 'IT', dial: '39', name: 'Italia', flag: '🇮🇹' },
  { code: 'CN', dial: '86', name: 'China', flag: '🇨🇳' },
  { code: 'JP', dial: '81', name: 'Japón', flag: '🇯🇵' },
  { code: 'KR', dial: '82', name: 'Corea del Sur', flag: '🇰🇷' },
  { code: 'IN', dial: '91', name: 'India', flag: '🇮🇳' },
];

const countryByCode = new Map(PHONE_COUNTRIES.map((country) => [country.code, country]));

/**
 * Une la clave de país y el número en el texto que se guarda.
 * México: "6381234567" (como siempre). Otro país: "+1 6025551234".
 * "Otro": se escribe el número completo con su +clave.
 */
export function composePhone(countryCode: FormDataEntryValue | null | undefined, number: FormDataEntryValue | null | undefined): string | null {
  const raw = String(number ?? '').trim().replace(/\s+/g, ' ');
  if (!raw) return null;
  const code = String(countryCode ?? 'MX');
  if (code === OTHER_COUNTRY) {
    const digits = raw.replace(/\D/g, '');
    return digits ? `+${digits}` : null;
  }
  const country = countryByCode.get(code) ?? countryByCode.get('MX')!;
  if (country.code === 'MX') return raw;
  // Si recepción pegó el número ya con su +clave, no la repetimos.
  let digits = raw.replace(/\D/g, '');
  if (raw.startsWith('+') && digits.startsWith(country.dial)) digits = digits.slice(country.dial.length);
  return digits ? `+${country.dial} ${digits}` : null;
}

/** Mensaje en español si el número no tiene un largo razonable; undefined si está bien. */
export function phoneProblem(countryCode: FormDataEntryValue | null | undefined, number: FormDataEntryValue | null | undefined): string | undefined {
  const raw = String(number ?? '').trim();
  if (!raw) return undefined;
  const digits = raw.replace(/\D/g, '');
  const code = String(countryCode ?? 'MX');
  if (code === OTHER_COUNTRY) {
    if (!raw.startsWith('+')) return 'Con "Otro país" escribe el número completo empezando con + y su clave.';
    return digits.length >= 8 && digits.length <= 15 ? undefined : 'El teléfono debe tener entre 8 y 15 dígitos con su clave.';
  }
  if (code === 'MX') return undefined; // Igual que antes: México no se valida aquí.
  return digits.length >= 6 && digits.length <= 14 ? undefined : 'Revisa el teléfono: parece incompleto.';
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

export function PhoneField({ countryName = 'phone_country', numberName = 'phone', placeholder = 'Celular (WhatsApp)', label, defaultPhone }: PhoneFieldProps) {
  const initial = splitPhone(defaultPhone);
  return (
    <div className="phone-field" role="group" aria-label={label ?? 'Teléfono'}>
      <select name={countryName} defaultValue={initial.country} aria-label="Clave de país">
        {PHONE_COUNTRIES.map((country) => <option key={country.code} value={country.code}>{country.flag} +{country.dial} {country.name}</option>)}
        <option value={OTHER_COUNTRY}>🌐 Otro país (escribir +clave)</option>
      </select>
      <input name={numberName} inputMode="tel" maxLength={24} placeholder={placeholder} aria-label={label ?? 'Teléfono'} defaultValue={initial.number} />
    </div>
  );
}
