import { apiConfig } from './config';
import { operationsApi } from './operations';
import { apiRequest } from './client';

/** Institution portal (ISSSTESON, ISSSTE, IMSS, Marina...): its own sign-in, not Keycloak. */

export type InstitutionRole = 'coordinator' | 'physician';
export interface InstitutionUser {
  id: string; institution_id: string; role: InstitutionRole; full_name: string; email: string;
  phone?: string | null; professional_license?: string | null; specialty?: string | null;
  is_active: boolean; has_password: boolean; invite_pending: boolean; last_login_at?: string | null; created_at: string;
}
export interface InstitutionInvite extends InstitutionUser { invite_url: string; invite_expires_at: string; email_sent: boolean }
export interface InstitutionMe { user: InstitutionUser; institution_name: string; expires_at: string }
export interface InstitutionAssignment { user_id: string; full_name: string; note?: string | null; created_at: string }
export interface InstitutionStudy {
  id: string; study_instance_uid: string; accession_number?: string | null; study_date?: string | null;
  description?: string | null; modalities: string[]; patient_name: string; patient_mrn?: string | null;
  patient_birth_date?: string | null; referring_physician?: string | null; images_available: boolean;
  report_signed: boolean; report_signed_at?: string | null; sent_to: InstitutionAssignment[]; note?: string | null;
}
export interface InstitutionStudyPage { items: InstitutionStudy[]; total: number; page: number; page_size: number }
/** What one patient had done on one day: the unit that is listed and downloaded. */
export interface InstitutionVisit {
  id: string; study_date?: string | null; patient_name: string; patient_mrn?: string | null; patient_birth_date?: string | null;
  images_available: boolean; reports_pending: number; studies: InstitutionStudy[];
}
export interface InstitutionVisitPage {
  items: InstitutionVisit[]; total: number; page: number; page_size: number; downloads_enabled: boolean; download_limit: number;
}
export type DownloadFormat = 'jpg' | 'dicom';
export interface AssignmentResult { user_id: string; full_name: string; email_sent: boolean; whatsapp_url?: string | null }
export interface StudyFilters { q?: string; modality?: string; date_from?: string; date_to?: string; report?: 'all' | 'signed' | 'pending'; page?: number }
export interface InvitePayload { full_name: string; email: string; phone?: string; professional_license?: string; specialty?: string }

export class PortalError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

const BASE = '/institution-portal';

function detailOf(payload: unknown): string | undefined {
  if (!payload || typeof payload !== 'object') return undefined;
  const detail = (payload as { detail?: unknown }).detail;
  if (typeof detail === 'string') return detail;
  if (Array.isArray(detail)) return 'Revisa los datos: hay un campo con formato incorrecto.';
  return undefined;
}

/** Plain fetch: the staff client turns every 401 into a Keycloak message, and here a 401 only
 * means "sign in again" with the server's own Spanish text. */
async function call<T>(path: string, init: { method?: string; json?: unknown } = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${apiConfig.baseUrl}${BASE}${path}`, {
      method: init.method ?? 'GET',
      credentials: 'include',
      headers: init.json === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: init.json === undefined ? undefined : JSON.stringify(init.json),
    });
  } catch {
    throw new PortalError('No hay conexión. Revisa tu internet e inténtalo de nuevo.', 0);
  }
  if (response.status === 204) return undefined as T;
  const payload = await response.json().catch(() => undefined);
  if (!response.ok) {
    throw new PortalError(detailOf(payload) ?? 'Algo salió mal. Inténtalo de nuevo en un momento.', response.status);
  }
  return payload as T;
}

function query(filters: StudyFilters): string {
  const params = new URLSearchParams();
  Object.entries(filters).forEach(([key, value]) => { if (value !== undefined && value !== '' && value !== 'all') params.set(key, String(value)); });
  const text = params.toString();
  return text ? `?${text}` : '';
}

export const institutionPortal = {
  me: () => call<InstitutionMe>('/me'),
  login: (email: string, password: string) => call<InstitutionMe>('/login', { method: 'POST', json: { email, password } }),
  acceptInvite: (token: string, password: string) => call<InstitutionMe>('/invite/accept', { method: 'POST', json: { token, password } }),
  logout: () => call<void>('/logout', { method: 'POST' }),
  changePassword: (current_password: string, new_password: string) => call<void>('/password', { method: 'POST', json: { current_password, new_password } }),
  studies: (filters: StudyFilters) => call<InstitutionStudyPage>(`/studies${query(filters)}`),
  visits: (filters: StudyFilters) => call<InstitutionVisitPage>(`/visits${query(filters)}`),
  /** Plain links: the browser saves the .zip while the server is still writing it. */
  visitDownloadUrl: (visitId: string, format: DownloadFormat) => `${apiConfig.baseUrl}${BASE}/visits/${encodeURIComponent(visitId)}/download?format=${format}`,
  allDownloadUrl: (filters: StudyFilters, format: DownloadFormat) => {
    const params = query({ ...filters, page: undefined });
    return `${apiConfig.baseUrl}${BASE}/visits/download${params ? `${params}&` : '?'}format=${format}`;
  },
  viewer: (studyId: string) => call<{ viewer_url: string; expires_at: string }>(`/studies/${encodeURIComponent(studyId)}/viewer`, { method: 'POST' }),
  reportUrl: (studyId: string) => `${apiConfig.baseUrl}${BASE}/studies/${encodeURIComponent(studyId)}/report.pdf`,
  physicians: () => call<InstitutionUser[]>('/physicians'),
  invitePhysician: (payload: InvitePayload) => call<InstitutionInvite>('/physicians', { method: 'POST', json: payload }),
  reinvitePhysician: (userId: string) => call<InstitutionInvite>(`/physicians/${encodeURIComponent(userId)}/invite`, { method: 'POST' }),
  deactivatePhysician: (userId: string) => call<void>(`/physicians/${encodeURIComponent(userId)}`, { method: 'DELETE' }),
  send: (studyId: string, userIds: string[], note?: string) =>
    call<AssignmentResult[]>(`/studies/${encodeURIComponent(studyId)}/assignments`, { method: 'POST', json: { user_ids: userIds, note: note || null } }),
  unsend: (studyId: string, userId: string) =>
    call<void>(`/studies/${encodeURIComponent(studyId)}/assignments/${encodeURIComponent(userId)}`, { method: 'DELETE' }),
};

/** Clinic side (Configuración → Instituciones), behind the staff sign-in. */
export interface Institution {
  id: string; name: string; payer_id?: string | null; referring_physician_ids: string[];
  notes?: string | null; is_active: boolean; created_at: string; updated_at: string;
}
export interface InstitutionWrite { name: string; payer_id?: string | null; referring_physician_ids: string[]; notes?: string | null; is_active: boolean }

async function staff<T>(path: string, init?: Parameters<typeof apiRequest<T>>[1]): Promise<T> {
  return (await apiRequest<T>(path, init)) as T;
}

export const institutionsApi = {
  list: () => staff<Institution[]>('/institutions'),
  create: (value: InstitutionWrite) => staff<Institution>('/institutions', { method: 'POST', json: value }),
  update: (id: string, value: InstitutionWrite) => staff<Institution>(`/institutions/${encodeURIComponent(id)}`, { method: 'PUT', json: value }),
  users: (id: string) => staff<InstitutionUser[]>(`/institutions/${encodeURIComponent(id)}/users`),
  createCoordinator: (id: string, value: InvitePayload) => staff<InstitutionInvite>(`/institutions/${encodeURIComponent(id)}/coordinator`, { method: 'POST', json: value }),
  reinvite: (userId: string) => staff<InstitutionInvite>(`/institutions/users/${encodeURIComponent(userId)}/invite`, { method: 'POST' }),
  deactivate: (userId: string) => staff<void>(`/institutions/users/${encodeURIComponent(userId)}`, { method: 'DELETE' }),
  referringPhysicians: operationsApi.referringPhysicians,
  payers: operationsApi.payers,
};

/** WhatsApp link (free wa.me, from the clinic's own phone) to send an invite when no email went out. */
export function inviteWhatsappUrl(invite: InstitutionInvite, from: string): string | undefined {
  if (!invite.phone) return undefined;
  const digits = invite.phone.length > 10 ? invite.phone : `52${invite.phone}`;
  const text = `Hola ${invite.full_name}, ${from} te dio acceso a los estudios en Radiodiagnóstico. Abre este enlace para elegir tu contraseña (vence en 7 días): ${invite.invite_url}`;
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}
