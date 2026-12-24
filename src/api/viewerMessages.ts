import { apiRequest } from './client';

/** Recado que un paciente dejó por WhatsApp fuera de horario porque el visor no le funciona. */
export interface ViewerMessage {
  id: string;
  contact_name: string | null;
  phone_last4: string | null;
  status: 'open' | 'closed';
  needs_reply: boolean;
  urgent: boolean;
  /** WhatsApp solo deja contestar 24 horas después del último mensaje del paciente. */
  can_reply: boolean;
  reply_until: string;
  opened_at: string;
  last_message_at: string;
}
export interface ViewerMessageText { id: string; direction: 'in' | 'out'; text: string; status: string; created_at: string }
export interface ViewerMessageDetail extends ViewerMessage { phone: string | null; messages: ViewerMessageText[] }
export interface ViewerMessageSummary { enabled: boolean; waiting: number; urgent_waiting: number }

async function required<T>(path: string, init?: Parameters<typeof apiRequest<T>>[1]): Promise<T> {
  const value = await apiRequest<T>(path, init);
  if (value === undefined) throw new Error('El servidor no envió respuesta.');
  return value;
}
const chat = (id: string) => `/whatsapp/handoffs/${encodeURIComponent(id)}`;

export const viewerMessagesApi = {
  summary: () => required<ViewerMessageSummary>('/whatsapp/handoffs/summary'),
  list: () => required<ViewerMessage[]>('/whatsapp/handoffs'),
  read: (id: string) => required<ViewerMessageDetail>(chat(id)),
  /** Repetir el mismo `requestId` no manda el mensaje dos veces. */
  reply: (id: string, text: string, requestId: string) =>
    required<ViewerMessageText>(`${chat(id)}/reply`, { method: 'POST', json: { text, request_id: requestId } }),
  close: (id: string) => required<ViewerMessage>(`${chat(id)}/close`, { method: 'POST', json: {} }),
};
