/** Lower case, no accents, single spaces: how physician names are compared and searched. */
export const foldName = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

/** Same rules as the API (name, 10 to 15 phone digits, e-mail), checked first to answer in Spanish. */
export function physicianProblem(value: { full_name: string; phone: string; email: string }): string | undefined {
  if (value.full_name.trim().length < 3) return 'Escribe el nombre completo del médico.';
  const digits = value.phone.replace(/\D/g, '');
  if (value.phone.trim() && (digits.length < 10 || digits.length > 15)) return 'El WhatsApp debe tener 10 dígitos (o hasta 15 con clave de país).';
  if (value.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.email.trim())) return 'Revisa el correo del médico.';
  return undefined;
}
