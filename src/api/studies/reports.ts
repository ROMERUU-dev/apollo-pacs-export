import { apiRequest } from '../client';
import { apiConfig } from '../config';

export type ReportState = 'unknown' | 'none' | 'draft' | 'final';

interface ReportStatusBatch {
  items: Array<{ study_instance_uid: string; status: ReportState; finalized_at: string | null }>;
}

/** Estado del reporte por StudyInstanceUID. Recepción solo distingue firmado / no firmado. */
export async function getReportStatuses(uids: string[]): Promise<Record<string, { status: ReportState; finalizedAt?: string }>> {
  const unique = [...new Set(uids.filter(Boolean))];
  if (!unique.length) return {};
  const data = await apiRequest<ReportStatusBatch>('/report-status', {
    method: 'POST',
    json: { study_instance_uids: unique },
    timeoutMs: 10_000,
  });
  const out: Record<string, { status: ReportState; finalizedAt?: string }> = {};
  for (const item of data?.items ?? []) out[item.study_instance_uid] = { status: item.status, finalizedAt: item.finalized_at ?? undefined };
  return out;
}

/** URL del PDF del reporte; para recepción la API solo lo entrega si está firmado. */
export function reportPdfUrl(studyInstanceUid: string): string {
  return `${apiConfig.baseUrl}/studies/by-study-uid/${encodeURIComponent(studyInstanceUid)}/report.pdf?fit=auto`;
}
