/**
 * Turns an API error body into one sentence in Spanish for Recepción, Caja and the médico.
 *
 * The API answers in three shapes: `{ detail: "English sentence" }`, `{ detail: { message } }`
 * (e.g. potential_duplicate) and FastAPI validation errors `{ detail: [{ loc, msg, type, ctx }] }`
 * (422). Before this, a 422 showed only "Unprocessable Content" and a 409 the English text.
 */

const FIELD_LABELS: Record<string, string> = {
  first_name: 'Nombre(s)',
  last_name: 'Apellido paterno',
  second_last_name: 'Apellido materno',
  middle_name: 'Segundo nombre',
  birth_date: 'Fecha de nacimiento',
  sex: 'Sexo',
  phone: 'Teléfono',
  email: 'Correo electrónico',
  address: 'Dirección',
  notes: 'Notas',
  opening_mxn: 'Fondo MXN',
  opening_usd: 'Fondo USD',
  counted_mxn: 'Conteo final MXN',
  counted_usd: 'Conteo final USD',
  amount: 'Importe',
  currency: 'Moneda',
  method: 'Método de pago',
  reason: 'Motivo',
  scheduled_at: 'Fecha y hora',
  scheduled_duration_minutes: 'Duración',
  scheduled_station_ae_title: 'AE Title del equipo',
  station_ae_title: 'AE Title del equipo',
  scheduled_station_name: 'Sala / equipo',
  station_name: 'Sala / equipo',
  modality: 'Modalidad',
  description: 'Estudio',
  priority: 'Prioridad',
  content: 'Reporte',
  full_name: 'Nombre del médico',
  code: 'Código',
  name: 'Nombre',
  mxn_per_usd: 'Tipo de cambio',
  commercial_name: 'Nombre comercial',
  legal_name: 'Razón social',
  tax_id: 'RFC',
  header_text: 'Encabezado',
  footer_text: 'Pie de ticket',
  final_message: 'Mensaje final',
  copies: 'Copias',
  images: 'Imágenes',
};

/** Server sentences Recepción and Caja can hit, in plain Spanish. Matched by exact text or prefix. */
const KNOWN_MESSAGES: Array<[string, string]> = [
  ['Card-only payments cannot generate cash change.', 'Con tarjeta solo se cobra el saldo, sin cambio. Baja el importe al saldo pendiente.'],
  ['Insufficient MXN cash to deliver change.', 'No hay suficiente efectivo en pesos en la caja para dar ese cambio.'],
  ['An open cash session is required.', 'Primero abre la caja en Apertura / Cierre.'],
  ['A cash session is already open.', 'Ya hay una caja abierta. Actualiza la pantalla.'],
  ['Cash session is already closed.', 'Esta caja ya estaba cerrada. Actualiza la pantalla.'],
  ['Cancelled quotes cannot be paid.', 'Esa cotización está cancelada; no se puede cobrar.'],
  ['Paid or cancelled quotes cannot be discounted.', 'Esa cotización ya está pagada o cancelada.'],
  ['The quote must be scheduled before it can be discounted.', 'Primero agenda la orden para poder dar descuento.'],
  ['A cancelled study cannot be discounted.', 'Uno de los estudios se canceló. Actualiza la pantalla.'],
  ['A study covered by a payer cannot be discounted.', 'Ese estudio lo cubre una institución. No lleva descuento en Caja.'],
  ['The price cannot be higher than', 'El precio no puede pasar del precio de lista.'],
  ['The price cannot be lower than what was already paid.', 'El paciente ya abonó más que eso.'],
  ['Quote is already paid.', 'Esa cotización ya está pagada.'],
  ['Quote is fully covered by payer resolutions', 'La aseguradora cubre todo; no hay saldo del paciente.'],
  ['No active USD exchange rate is configured.', 'Falta el tipo de cambio. Captúralo en Configuración.'],
  ['This Idempotency-Key was already used', 'El cobro ya se estaba registrando. Actualiza la pantalla antes de intentarlo otra vez.'],
  ['Completed or cancelled orders cannot be cancelled.', 'La orden ya estaba completada o cancelada.'],
  ['Only registered or scheduled orders can be rescheduled.', 'Solo se reprograma una orden que aún no empieza.'],
  ['Birth date cannot be in the future.', 'La fecha de nacimiento no puede ser futura.'],
  ['A patient is required before scheduling.', 'Asocia un paciente antes de agendar.'],
  ['The quote was already scheduled or a slot conflicted.', 'Ese horario ya se ocupó o la cotización ya estaba agendada. Actualiza e intenta otra vez.'],
  ['Quote was only partially scheduled', 'La cotización quedó agendada a medias; revisa la Worklist.'],
  ['Catalog code already exists.', 'Ya existe un estudio con ese código.'],
  ['Procedure definition code already exists.', 'Ya existe un procedimiento con ese código.'],
  ['One or more active catalog items were not found.', 'Uno de los estudios ya no está activo en el catálogo. Actualiza la pantalla.'],
  ['Referring physician not found', 'Ese médico ya no está en el directorio. Elige otro.'],
  ['Patient not found.', 'No se encontró al paciente. Actualiza la pantalla.'],
  ['Order not found.', 'No se encontró la orden. Actualiza la pantalla.'],
  ['Quote not found.', 'No se encontró la cotización. Actualiza la pantalla.'],
  ['Paid quotes are immutable.', 'Una cotización pagada ya no se puede cambiar.'],
  ['An amendment reason is required after finalization.', 'El reporte ya estaba firmado; escribe el motivo del cambio.'],
  ['Report version is stale', 'El reporte cambió en otra ventana. Recarga para ver la versión actual.'],
];

function label(loc: unknown): string {
  const parts = Array.isArray(loc) ? loc.filter((part) => part !== 'body' && part !== 'query' && part !== 'path') : [];
  const field = [...parts].reverse().find((part): part is string => typeof part === 'string');
  if (!field) return 'Un dato';
  return FIELD_LABELS[field] ?? field;
}

function describeValidation(item: Record<string, unknown>): string {
  const field = label(item.loc);
  const ctx = (item.ctx && typeof item.ctx === 'object' ? item.ctx : {}) as Record<string, unknown>;
  const type = String(item.type ?? '');
  switch (type) {
    case 'missing': return `${field}: es obligatorio.`;
    case 'string_too_short': return Number(ctx.min_length) <= 1 ? `${field}: no puede quedar vacío.` : `${field}: escribe al menos ${ctx.min_length} letras.`;
    case 'string_too_long': return `${field}: máximo ${ctx.max_length} caracteres.`;
    case 'decimal_parsing': case 'float_parsing': case 'int_parsing': case 'decimal_type': case 'float_type': case 'int_type':
      return `${field}: escribe un número (usa 0 si no hay).`;
    case 'greater_than': return `${field}: debe ser mayor que ${ctx.gt}.`;
    case 'greater_than_equal': return `${field}: no puede ser menor que ${ctx.ge}.`;
    case 'less_than_equal': return `${field}: no puede ser mayor que ${ctx.le}.`;
    case 'decimal_max_places': return `${field}: máximo ${ctx.decimal_places} decimales.`;
    case 'date_parsing': case 'date_from_datetime_parsing': case 'datetime_parsing': case 'datetime_from_date_parsing':
      return `${field}: fecha no válida.`;
    case 'literal_error': case 'enum': return `${field}: opción no válida.`;
    case 'list_too_short': return `${field}: elige al menos uno.`;
    default: {
      const msg = String(item.msg ?? '').replace(/^Value error, /, '');
      return msg ? `${field}: ${translateSentence(msg)}` : `${field}: dato no válido.`;
    }
  }
}

function translateSentence(text: string): string {
  const hit = KNOWN_MESSAGES.find(([english]) => text === english || text.startsWith(english));
  return hit ? hit[1] : text;
}

/** One readable sentence for an API error body, or undefined when the body says nothing useful. */
export function apiErrorMessage(payload: unknown): string | undefined {
  if (typeof payload === 'string') return payload.trim() ? translateSentence(payload.trim()) : undefined;
  if (!payload || typeof payload !== 'object') return undefined;
  const body = payload as Record<string, unknown>;
  const detail = body.detail;
  if (Array.isArray(detail)) {
    const lines = detail.filter((item): item is Record<string, unknown> => !!item && typeof item === 'object').map(describeValidation);
    return lines.length ? [...new Set(lines)].join(' ') : undefined;
  }
  if (detail && typeof detail === 'object') {
    const message = (detail as Record<string, unknown>).message;
    if (typeof message === 'string' && message) return translateSentence(message);
  }
  for (const key of ['detail', 'message', 'error', 'title']) {
    const value = body[key];
    if (typeof value === 'string' && value) return translateSentence(value);
  }
  return undefined;
}

/** Fallback when the body says nothing: still say what kind of problem it was. */
export function statusMessage(status: number): string {
  if (status === 400 || status === 422) return 'Hay un dato que el sistema no aceptó. Revisa el formulario.';
  if (status === 403) return 'Tu usuario no tiene permiso para esta acción.';
  if (status === 404) return 'No se encontró. Actualiza la pantalla.';
  if (status === 409) return 'Alguien más cambió esto. Actualiza la pantalla e intenta otra vez.';
  if (status === 502 || status === 503 || status === 504) return 'El servidor no respondió. Intenta otra vez en un momento.';
  if (status >= 500) return 'Error del servidor. Intenta otra vez; si sigue, avisa a sistemas.';
  return `Error ${status}.`;
}
