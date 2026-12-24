import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { ApiError } from '../../api/client';
import { viewerMessagesApi, type ViewerMessage, type ViewerMessageDetail } from '../../api/viewerMessages';

const REFRESH_MS = 30_000;
const CLINIC_TIME_ZONE = 'America/Hermosillo';

function friendlyError(error: unknown, action: string): string {
  if (error instanceof ApiError) {
    if (error.status === 401 || error.status === 403) return 'Tu sesión no tiene permiso o expiró. Vuelve a entrar.';
    if (error.status === 409 || error.status === 502) return error.message;
    return `No se pudo ${action}. Intenta de nuevo.`;
  }
  return `Sin conexión, no se pudo ${action}. Revisa la red e intenta de nuevo.`;
}
const when = (iso: string) => new Date(iso).toLocaleString('es-MX', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: CLINIC_TIME_ZONE });
const hour = (iso: string) => new Date(iso).toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit', timeZone: CLINIC_TIME_ZONE });
const nameOf = (item: ViewerMessage) => item.contact_name || 'Sin nombre';
/** "5216381234567" → "638 123 4567"; los extranjeros se muestran con su clave. */
export function readablePhone(value: string): string {
  const national = /^52(?:1)?(\d{3})(\d{3})(\d{4})$/.exec(value);
  return national ? `${national[1]} ${national[2]} ${national[3]}` : `+${value}`;
}

/** Foto del paciente. Se baja al abrir el recado y se suelta al salir. */
function MessagePhoto({ chatId, messageId }: { chatId: string; messageId: string }) {
  const [url, setUrl] = useState<string>();
  const [problem, setProblem] = useState<'gone' | 'failed'>();
  const [tries, setTries] = useState(0);
  useEffect(() => {
    let alive = true; let created: string | undefined;
    viewerMessagesApi.image(chatId, messageId)
      .then((blob) => { if (alive) { created = URL.createObjectURL(blob); setUrl(created); } })
      .catch((e) => { if (alive) setProblem(e instanceof ApiError && (e.status === 410 || e.status === 415) ? 'gone' : 'failed'); });
    return () => { alive = false; if (created) URL.revokeObjectURL(created); };
  }, [chatId, messageId, tries]);
  if (problem === 'gone') return <small>La foto ya no está disponible.</small>;
  if (problem) return <button type="button" className="secondary-action" onClick={() => { setProblem(undefined); setTries((n) => n + 1); }}>Volver a cargar la foto</button>;
  if (!url) return <small>Cargando foto…</small>;
  return <a href={url} target="_blank" rel="noreferrer"><img className="message-photo" src={url} alt="Foto que mandó el paciente" /></a>;
}

/** Recados de WhatsApp sobre el visor: contestar mientras se pueda, llamar si ya pasó el plazo, y cerrar. */
export function ViewerMessages({ onChanged }: { onChanged?: () => void }) {
  const [items, setItems] = useState<ViewerMessage[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [selectedId, setSelectedId] = useState<string>();
  const [detail, setDetail] = useState<ViewerMessageDetail>();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const selectedRef = useRef<string | undefined>(undefined);
  selectedRef.current = selectedId;
  // El mismo intento conserva su clave, así reintentar tras un corte no manda doble.
  const attempt = useRef<{ text: string; id: string } | undefined>(undefined);

  const openChat = useCallback(async (id: string) => {
    const next = await viewerMessagesApi.read(id);
    if (selectedRef.current === id) setDetail(next);
  }, []);
  const load = useCallback(async () => {
    try {
      const next = await viewerMessagesApi.list();
      setItems(next); setError(undefined);
      const current = selectedRef.current;
      if (current && next.some((item) => item.id === current)) await openChat(current);
      else setSelectedId(next[0]?.id);
    } catch (e) { setError(friendlyError(e, 'cargar los recados')); } finally { setLoaded(true); }
  }, [openChat]);
  useEffect(() => {
    void load();
    const timer = window.setInterval(() => { void load(); }, REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [load]);
  useEffect(() => {
    setDetail(undefined); setText(''); attempt.current = undefined;
    if (selectedId) openChat(selectedId).catch((e) => setError(friendlyError(e, 'abrir el recado')));
  }, [selectedId, openChat]);

  async function run(work: () => Promise<unknown>, action: string) {
    setBusy(true); setError(undefined);
    try { await work(); await load(); onChanged?.(); } catch (e) { setError(friendlyError(e, action)); } finally { setBusy(false); }
  }
  function send(event: FormEvent) {
    event.preventDefault();
    const body = text.trim();
    if (!detail || !body) return;
    void run(async () => {
      if (attempt.current?.text !== body) attempt.current = { text: body, id: crypto.randomUUID() };
      try {
        await viewerMessagesApi.reply(detail.id, body, attempt.current.id);
      } catch (e) {
        // WhatsApp lo rechazó: el siguiente intento es un mensaje nuevo. En otro error pudo haber salido.
        if (e instanceof ApiError && e.status === 502) attempt.current = undefined;
        throw e;
      }
      attempt.current = undefined; setText('');
    }, 'mandar la respuesta');
  }

  return <section className="unassigned-tray">
    <div className="table-tools">
      <div><h2>Recados</h2><p>Pacientes que escribieron por WhatsApp porque el visor no les funciona.</p></div>
      <button className="secondary-action" disabled={busy} onClick={() => void load()}>Actualizar</button>
    </div>
    {error && <div className="inline-notice error" role="alert">{error}</div>}
    {!loaded ? <div className="empty-table">Cargando…</div> : !items.length ? <div className="empty-table">No hay recados.</div> :
      <div className="unassigned-layout">
        <div className="unassigned-list" aria-label="Recados">
          {items.map((item) => <button key={item.id} className={item.id === selectedId ? 'unassigned-card selected' : 'unassigned-card'} aria-pressed={item.id === selectedId} onClick={() => { setError(undefined); setSelectedId(item.id); }}>
            <span className="unassigned-card__top">{item.urgent && <i className="message-urgent">Urgente</i>}<small>{when(item.last_message_at)}</small></span>
            <strong>{nameOf(item)}</strong>
            <small>{item.phone_last4 ? `Termina en ${item.phone_last4} · ` : ''}{item.needs_reply ? 'Sin contestar' : 'Contestado'}</small>
          </button>)}
        </div>
        {!detail ? <div className="dialog-state">Abriendo…</div> : <div className="unassigned-detail">
          <div className="unassigned-typed"><strong>{nameOf(detail)}</strong><small>{detail.phone ? `Tel. ${readablePhone(detail.phone)}` : 'WhatsApp no comparte su teléfono'}</small></div>
          <ol className="message-thread" aria-label="Conversación">
            {detail.messages.map((message) => <li key={message.id} className={message.direction === 'out' ? 'sent' : undefined}>
              {message.has_image && <MessagePhoto chatId={detail.id} messageId={message.id} />}<p>{message.text}</p><small>{message.direction === 'out' ? 'Clínica · ' : ''}{when(message.created_at)}{message.status === 'failed' ? ' · No se envió' : ''}</small>
            </li>)}
          </ol>
          {detail.bot_paused_until
            ? <div className="inline-notice">Respuestas automáticas en pausa hasta las {hour(detail.bot_paused_until)} o hasta cerrar el recado.</div>
            : detail.can_reply && <div className="message-take"><small>Al contestar se pausan las respuestas automáticas.</small><button type="button" className="secondary-action" disabled={busy} onClick={() => void run(() => viewerMessagesApi.take(detail.id), 'pausar las respuestas automáticas')}>Pausarlas ya</button></div>}
          {detail.can_reply
            ? <form className="message-reply" onSubmit={send}>
              <label>Respuesta por WhatsApp<textarea value={text} rows={3} maxLength={4096} onChange={(event) => setText(event.target.value)} /></label>
              <small>Plazo para contestar: {when(detail.reply_until)}</small>
              <div className="dialog-actions"><button type="button" className="secondary-action" disabled={busy} onClick={() => void run(() => viewerMessagesApi.close(detail.id), 'cerrar el recado')}>Cerrar recado</button><button className="primary-action" disabled={busy || !text.trim()}>{busy ? 'Enviando…' : 'Enviar'}</button></div>
            </form>
            : <><div className="inline-notice">Pasaron más de 24 horas y WhatsApp ya no deja contestar aquí. {detail.phone ? 'Llámale por teléfono.' : 'Si vuelve a escribir, podrás contestarle.'}</div>
              <div className="dialog-actions"><button className="secondary-action" disabled={busy} onClick={() => void run(() => viewerMessagesApi.close(detail.id), 'cerrar el recado')}>Cerrar recado</button></div></>}
        </div>}
      </div>}
  </section>;
}
