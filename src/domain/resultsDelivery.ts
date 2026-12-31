/**
 * Entrega de resultados desde recepción: enlace público del estudio, mensaje para el
 * WhatsApp de la clínica (wa.me, no la API de Meta) y textos de estado.
 */

/** Enlace que abre el paciente: el de la API, o el portal público + la ruta del token. */
export function studyPublicLink(share: { public_url?: string | null; redeem_url?: string }, publicBase?: string | null): string {
  if (share.public_url) return share.public_url;
  const base = (publicBase || window.location.origin).replace(/\/+$/, '');
  return `${base}${share.redeem_url ?? ''}`;
}

/** Los extranjeros se guardan con "+clave"; para ellos el mensaje va también en inglés. */
export function isForeignNumber(whatsappNumber: string | null | undefined): boolean {
  return Boolean(whatsappNumber) && !String(whatsappNumber).startsWith('52');
}

export function resultsMessage(link: string, clinic: string, bilingual: boolean, givenName?: string | null): string {
  const name = (givenName ?? '').trim();
  // Con el nombre de pila: varios pacientes pueden compartir un teléfono (mamá con sus hijos).
  const whose = name ? `Los resultados de *${name}*` : 'Sus resultados';
  const spanish = `Hola, le escribimos de ${clinic}. ${whose} ya están disponibles en este enlace seguro (le sirve por 5 años):\n${link}\n\nPara abrirlo se le pedirá la fecha de nacimiento o el apellido del paciente.`;
  if (!bilingual) return spanish;
  const englishWhose = name ? `${name}'s results are` : 'Your results are';
  return `${spanish}\n\nHello, this is ${clinic}. ${englishWhose} available at the secure link above (it works for 5 years). You will be asked for the patient's date of birth or last name.`;
}

/**
 * Para un médico (cualquier número, no se guarda). Solo el nombre de pila: el enlace pide el apellido,
 * así que un mensaje mandado al número equivocado no trae la clave para abrirlo.
 */
export function physicianMessage(link: string, clinic: string, patientName: string, studyLabel: string, doctorName?: string | null): string {
  const greeting = doctorName?.trim() ? `Hola, Dr(a). ${doctorName.trim()}.` : 'Hola, doctor(a).';
  return `${greeting} Le compartimos de ${clinic} el estudio de ${patientName} (${studyLabel}) en este enlace seguro (sirve por 5 años):\n${link}\n\nPara abrirlo se le pedirá el apellido del paciente.`;
}

/** wa.me abre el WhatsApp instalado en la computadora (o WhatsApp Web) con el mensaje escrito. */
export function receptionWhatsAppUrl(whatsappNumber: string, text: string): string {
  return `https://wa.me/${whatsappNumber.replace(/\D/g, '')}?text=${encodeURIComponent(text)}`;
}

/**
 * Número para wa.me a partir de lo que guarda PhoneField: México sin clave (10 dígitos → 52…),
 * extranjeros con "+clave". Vacío si no parece un celular.
 */
export function whatsappDigits(stored: string | null | undefined): string {
  const raw = String(stored ?? '').trim();
  const digits = raw.replace(/\D/g, '');
  if (raw.startsWith('+')) return digits.length >= 8 && digits.length <= 15 ? digits : '';
  if (digits.length === 10) return `52${digits}`;
  if (digits.length === 13 && digits.startsWith('521')) return `52${digits.slice(3)}`;
  if (digits.length === 12 && digits.startsWith('52')) return digits;
  return '';
}

export const AUTO_SENDER = 'report-signed';

export function deliveryOrigin(requestedBy: string): string {
  return requestedBy === AUTO_SENDER ? 'Automático al firmar' : `Enviado por ${requestedBy}`;
}

/** La API manda el número completo con clave de país y sin signos; un correo o un número parcial va tal cual. */
export function linkDestination(value: string): string {
  if (!/^\d+$/.test(value)) return value;
  return value.length === 12 && value.startsWith('52') ? displayPhone(value.slice(2)) : `+${value}`;
}

/** Cómo reconoce recepción un enlace activo: a dónde se mandó o de dónde salió. */
export function linkOrigin(link: { purpose?: string | null; destinations: string[]; to_physician: boolean }): string {
  const to = link.destinations.map(linkDestination).join(', ');
  if (link.to_physician) return to ? `Enviado a un médico: ${to}` : 'Enviado a un médico, sin número guardado';
  if (to) return `Enviado a ${to}`;
  if (link.purpose === 'qr') return 'QR del estudio, sin número';
  if (link.purpose === 'reception_whatsapp') return 'WhatsApp de recepción, sin número guardado';
  return 'Enlace creado en recepción';
}

export function displayPhone(phone: string | null | undefined): string {
  const raw = String(phone ?? '').trim();
  if (!raw) return '';
  if (raw.startsWith('+')) return raw;
  const digits = raw.replace(/\D/g, '');
  return digits.length === 10 ? `+52 ${digits.slice(0, 3)} ${digits.slice(3, 6)} ${digits.slice(6)}` : raw;
}

/** Un estudio sin paciente ligado (suelto) no tiene teléfono ni a quién entregarse. */
export function studyHasPatient(study: { patientId: string; medicalRecordNumber?: string | null }): boolean {
  return study.patientId !== 'unreconciled' && study.patientId !== study.medicalRecordNumber;
}
