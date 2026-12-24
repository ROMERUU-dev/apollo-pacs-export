import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../api/client';
import { viewerMessagesApi, type ViewerMessage } from '../../api/viewerMessages';
import { ViewerMessages, readablePhone } from './ViewerMessages';

const chat = (over: Partial<ViewerMessage> = {}): ViewerMessage => ({
  id: 'c1', contact_name: 'Ana', phone_last4: '4567', status: 'open', needs_reply: true, urgent: true, can_reply: true,
  reply_until: '2026-12-25T04:00:00Z', bot_paused: false, bot_paused_until: null, opened_at: '2026-12-24T04:00:00Z', last_message_at: '2026-12-24T04:00:00Z', ...over,
});
function serve(item: ViewerMessage, phone: string | null = '5216381234567', photo = false) {
  vi.spyOn(viewerMessagesApi, 'list').mockResolvedValue([item]);
  vi.spyOn(viewerMessagesApi, 'read').mockResolvedValue({ ...item, phone, messages: [{ id: 'm1', direction: 'in', text: 'La placa sale en negro', status: 'received', has_image: photo, created_at: '2026-12-24T04:00:00Z' }] });
}

describe('ViewerMessages', () => {
  beforeEach(() => { vi.stubGlobal('crypto', { randomUUID: vi.fn().mockReturnValueOnce('req-1').mockReturnValueOnce('req-2') }); });
  afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  it('shows the message, its priority and sends an answer', async () => {
    serve(chat());
    const reply = vi.spyOn(viewerMessagesApi, 'reply').mockResolvedValue({ id: 'm2', direction: 'out', text: 'x', status: 'provider_accepted', has_image: false, created_at: '' });
    const onChanged = vi.fn();
    render(<ViewerMessages onChanged={onChanged} />);
    expect(await screen.findByText('La placa sale en negro')).toBeTruthy();
    expect(screen.getByText('Urgente')).toBeTruthy();
    expect(screen.getByText('Tel. 638 123 4567')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Respuesta por WhatsApp'), { target: { value: ' Prueba con Chrome ' } });
    fireEvent.click(screen.getByText('Enviar'));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(reply).toHaveBeenCalledWith('c1', 'Prueba con Chrome', 'req-1');
  });

  it('reuses the request after a network cut, but not after WhatsApp rejects it', async () => {
    serve(chat());
    const reply = vi.spyOn(viewerMessagesApi, 'reply').mockRejectedValueOnce(new TypeError('network')).mockRejectedValueOnce(new ApiError('WhatsApp no aceptó el mensaje.', 502)).mockRejectedValue(new TypeError('network'));
    render(<ViewerMessages />);
    fireEvent.change(await screen.findByLabelText('Respuesta por WhatsApp'), { target: { value: 'Hola' } });
    for (let n = 1; n <= 3; n += 1) {
      await waitFor(() => expect((screen.getByText('Enviar') as HTMLButtonElement).disabled).toBe(false));
      fireEvent.click(screen.getByText('Enviar'));
      await waitFor(() => expect(reply).toHaveBeenCalledTimes(n));
    }
    expect(reply.mock.calls.map((call) => call[2])).toEqual(['req-1', 'req-1', 'req-2']);
  });

  it('asks to call once WhatsApp no longer allows an answer', async () => {
    serve(chat({ can_reply: false }));
    const close = vi.spyOn(viewerMessagesApi, 'close').mockResolvedValue(chat({ status: 'closed' }));
    render(<ViewerMessages />);
    expect(await screen.findByText(/Llámale por teléfono/)).toBeTruthy();
    expect(screen.queryByLabelText('Respuesta por WhatsApp')).toBeNull();
    fireEvent.click(screen.getByText('Cerrar recado'));
    await waitFor(() => expect(close).toHaveBeenCalledWith('c1'));
  });

  it('keeps the request when the server says it is still being sent', async () => {
    serve(chat());
    const reply = vi.spyOn(viewerMessagesApi, 'reply').mockRejectedValue(new ApiError('Ese mensaje todavía se está enviando.', 409));
    render(<ViewerMessages />);
    fireEvent.change(await screen.findByLabelText('Respuesta por WhatsApp'), { target: { value: 'Hola' } });
    for (let n = 1; n <= 2; n += 1) {
      await waitFor(() => expect((screen.getByText('Enviar') as HTMLButtonElement).disabled).toBe(false));
      fireEvent.click(screen.getByText('Enviar'));
      await waitFor(() => expect(reply).toHaveBeenCalledTimes(n));
    }
    expect(reply.mock.calls.map((call) => call[2])).toEqual(['req-1', 'req-1']);
  });

  it('pauses the automatic answers on request', async () => {
    serve(chat());
    const take = vi.spyOn(viewerMessagesApi, 'take').mockImplementation(async () => { const taken = chat({ bot_paused: true, bot_paused_until: '2026-12-24T06:00:00Z' }); serve(taken); return taken; });
    render(<ViewerMessages />);
    fireEvent.click(await screen.findByText('Pausarlas ya'));
    expect(await screen.findByText(/en pausa hasta las 11:00/)).toBeTruthy();
    expect(take).toHaveBeenCalledWith('c1');
    expect(screen.queryByText('Pausarlas ya')).toBeNull();
  });

  it('shows the photos, and says when WhatsApp no longer has one', async () => {
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:foto'), revokeObjectURL: vi.fn() }));
    serve(chat(), undefined, true);
    const image = vi.spyOn(viewerMessagesApi, 'image').mockResolvedValue(new Blob(['x']));
    const view = render(<ViewerMessages />);
    expect((await screen.findByAltText('Foto que mandó el paciente') as HTMLImageElement).src).toBe('blob:foto');
    expect(image).toHaveBeenCalledWith('c1', 'm1');
    view.unmount();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:foto');
    image.mockRejectedValue(new ApiError('x', 410));
    render(<ViewerMessages />);
    expect(await screen.findByText('La foto ya no está disponible.')).toBeTruthy();
  });

  it('formats foreign numbers with their code', () => {
    expect(readablePhone('16025551234')).toBe('+16025551234');
    expect(readablePhone('526381234567')).toBe('638 123 4567');
  });
});
