import { apiRequest, apiRequestWithResponse } from './client';

/** Estudio que llegó del equipo sin paciente (capturado a mano, sin Worklist). */
export interface UnassignedStudy {
  id: string;
  study_instance_uid: string;
  source_patient_name: string | null;
  source_patient_identifier: string | null;
  accession_number: string | null;
  description: string | null;
  study_date: string | null;
  study_time: string | null;
  modalities: string[];
  series_count: number;
  instance_count: number;
  viewer_available: boolean;
  received_at: string;
}

export interface OpenOrderHint { id: string; accession_number: string; modality: string; description: string | null; scheduled_at: string | null; status: string }

export interface PatientSuggestion {
  patient_id: string; mrn: string; full_name: string; birth_date: string; sex: string; phone: string | null;
  score: number; reasons: string[]; open_orders: OpenOrderHint[];
}

export interface AssignmentResult { study_id: string; patient_id: string | null; order_id: string | null; patient_name: string | null; mrn: string | null; audit_id: string | null; note?: string | null }

export interface AssignmentEvent { id: string; action: 'assigned_to_patient' | 'patient_assignment_undone' | 'patient_reassigned' | 'patient_reassignment_undone'; actor: string; created_at: string; patient_id: string | null; order_id: string | null; reason: string | null }

export interface RecentAssignment { event: AssignmentEvent; study: UnassignedStudy; patient_name: string | null; mrn: string | null; order?: OpenOrderHint | null }

/** Estudio ya unido a un paciente, listo para corregir si las imágenes son de otra persona. */
export interface StudyCorrectionInfo {
  study_id: string; study_instance_uid: string; description: string | null; modalities: string[];
  study_date: string | null; study_time: string | null; instance_count: number; received_at: string;
  header_patient_name: string | null;
  patient: { id: string; mrn: string; full_name: string; birth_date: string } | null;
  order: { id: string; accession_number: string; modality: string; description: string | null; status: string } | null;
  active_share_count: number; signed_report: boolean; sent_to_eden_count: number; warnings: string[];
}

export interface ReassignmentResult {
  study_id: string; patient_id: string | null; order_id: string | null; patient_name: string | null; mrn: string | null;
  audit_id: string; previous_patient_name: string | null; source_order_reopened: boolean; target_order_closed: boolean;
  revoked_share_count: number; notes: string[];
}

async function required<T>(path: string, init?: Parameters<typeof apiRequest<T>>[1]): Promise<T> {
  const value = await apiRequest<T>(path, init);
  if (value === undefined) throw new Error('El servidor no envió respuesta.');
  return value;
}

export const unassignedStudiesApi = {
  async list(limit = 100): Promise<{ items: UnassignedStudy[]; total: number }> {
    const { data, response } = await apiRequestWithResponse<UnassignedStudy[]>(`/unassigned-studies?limit=${limit}`);
    const items = data ?? [];
    const total = Number(response.headers.get('X-Total-Count') ?? items.length);
    return { items, total: Number.isFinite(total) ? total : items.length };
  },
  recent: (limit = 10) => required<RecentAssignment[]>(`/unassigned-studies/recently-assigned?limit=${limit}`),
  search: (studyId: string, query: string, signal?: AbortSignal) =>
    required<PatientSuggestion[]>(`/unassigned-studies/${encodeURIComponent(studyId)}/patient-search?q=${encodeURIComponent(query)}`, { signal }),
  suggestions: (studyId: string) => required<PatientSuggestion[]>(`/unassigned-studies/${encodeURIComponent(studyId)}/suggestions`),
  assign: (studyId: string, patientId: string, orderId: string | null) =>
    required<AssignmentResult>(`/studies/${encodeURIComponent(studyId)}/patient-assignment`, { method: 'POST', json: { patient_id: patientId, order_id: orderId } }),
  undo: (studyId: string) =>
    required<AssignmentResult>(`/studies/${encodeURIComponent(studyId)}/patient-assignment/undo`, { method: 'POST', json: {} }),
  /** Estudios de una orden, con avisos, para «Las imágenes son de otra persona». */
  correctionForOrder: (orderId: string) => required<StudyCorrectionInfo[]>(`/orders/${encodeURIComponent(orderId)}/patient-correction`),
  reassign: (studyId: string, patientId: string, orderId: string | null, reason: string) =>
    required<ReassignmentResult>(`/studies/${encodeURIComponent(studyId)}/patient-reassignment`, { method: 'POST', json: { patient_id: patientId, order_id: orderId, reason } }),
  undoReassign: (studyId: string) =>
    required<ReassignmentResult>(`/studies/${encodeURIComponent(studyId)}/patient-reassignment/undo`, { method: 'POST', json: {} }),
};

/** "MORALES^JAVIER^^" (DICOM) → "MORALES JAVIER". */
export function typedName(value: string | null | undefined): string {
  const clean = (value ?? '').replace(/\^+/g, ' ').replace(/\s+/g, ' ').trim();
  return clean || 'Sin nombre';
}
