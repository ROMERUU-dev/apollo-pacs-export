import { apiRequest, ApiError } from './client';
import { apiConfig } from './config';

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
  /** Mientras alguien atiende el chat, las respuestas automáticas están en pausa. */
  bot_paused: boolean;
  bot_paused_until: string | null;
  opened_at: string;
  last_message_at: string;
}
export interface ViewerMessageText { id: string; direction: 'in' | 'out'; text: string; status: string; has_image: boolean; created_at: string }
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
  take: (id: string) => required<ViewerMessage>(`${chat(id)}/take`, { method: 'POST', json: {} }),
  /** La foto se pide a WhatsApp cada vez; 410 si ya la borró. */
  image: async (id: string, messageId: string): Promise<Blob> => {
    const response = await fetch(`${apiConfig.baseUrl}${chat(id)}/messages/${encodeURIComponent(messageId)}/image`, { credentials: 'include', headers: { Accept: 'image/jpeg' } });
    if (!response.ok) throw new ApiError('No se pudo abrir la foto.', response.status);
    return response.blob();
  },
  close: (id: string) => required<ViewerMessage>(`${chat(id)}/close`, { method: 'POST', json: {} }),
};
