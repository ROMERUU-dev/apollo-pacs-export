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

export function resultsMessage(link: string, clinic: string, bilingual: boolean): string {
  const spanish = `Hola, le escribimos de ${clinic}. Sus resultados ya están disponibles en este enlace seguro (vence en 72 horas):\n${link}\n\nPara abrirlo se le pedirá su fecha de nacimiento o su apellido.`;
  if (!bilingual) return spanish;
  return `${spanish}\n\nHello, this is ${clinic}. Your results are available at the secure link above (it expires in 72 hours). You will be asked for your date of birth or last name.`;
}

/** wa.me abre el WhatsApp instalado en la computadora (o WhatsApp Web) con el mensaje escrito. */
export function receptionWhatsAppUrl(whatsappNumber: string, text: string): string {
  return `https://wa.me/${whatsappNumber.replace(/\D/g, '')}?text=${encodeURIComponent(text)}`;
}

export const AUTO_SENDER = 'report-signed';

export function deliveryOrigin(requestedBy: string): string {
  return requestedBy === AUTO_SENDER ? 'Automático al firmar' : `Enviado por ${requestedBy}`;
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
