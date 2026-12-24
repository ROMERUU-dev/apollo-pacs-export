/** Los estudios se muestran en la hora de la clínica (Puerto Peñasco), aunque la computadora esté en otra zona. */
export const CLINIC_TIME_ZONE = 'America/Hermosillo';

/** Hora sola si el estudio es de hoy en la clínica; si no, día y hora. */
export function clinicTimeLabel(iso?: string, now: Date = new Date()): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const day = (value: Date) => value.toLocaleDateString('es-MX', { timeZone: CLINIC_TIME_ZONE });
  const time = date.toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit', timeZone: CLINIC_TIME_ZONE });
  if (day(date) === day(now)) return time;
  return `${date.toLocaleDateString('es-MX', { day: '2-digit', month: 'short', timeZone: CLINIC_TIME_ZONE })} ${time}`;
}
