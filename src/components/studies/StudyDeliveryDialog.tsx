import { useEffect, useRef, useState, type FormEvent, type MouseEvent } from 'react';
import { operationsApi, type DeliveryChannel, type DeliveryOptions, type StudyDelivery } from '../../api/operations';
import { CLINIC } from '../../brand';
import { deliveryOrigin, displayPhone, isForeignNumber, physicianMessage, receptionWhatsAppUrl, resultsMessage, studyPublicLink, whatsappDigits } from '../../domain/resultsDelivery';
import { PhoneField, composePhone, phoneProblem } from '../reception/PhoneField';
import { ActiveLinks } from './ActiveLinks';
import { QrCode, downloadQrPng } from './QrCode';

const channelLabel = (channel: DeliveryChannel) => channel === 'email' ? 'Correo electrónico' : 'WhatsApp';
const clinicName = `${CLINIC.name} ${CLINIC.location}`;
const errorText = (error: unknown, fallback: string) => error instanceof Error ? error.message : fallback;

interface CreatedLink { url: string; expiresAt: string }

/**
 * `doctor`: abierto desde la lista de estudios del médico; el reenvío sale del WhatsApp de esa
 * computadora, no del de recepción. En ambos el número del expediente solo cambia si marcan la casilla.
 */
export type DeliveryDesk = 'reception' | 'doctor';

export function StudyDeliveryDialog({ studyId, studyLabel, patientName, onClose, desk = 'reception' }: { studyId: string; studyLabel: string; patientName?: string; onClose: () => void; desk?: DeliveryDesk }) {
  const [options, setOptions] = useState<DeliveryOptions>();
  const [history, setHistory] = useState<StudyDelivery[]>([]);
  const [channels, setChannels] = useState<DeliveryChannel[]>([]);
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [editingPhone, setEditingPhone] = useState(false);
  /** Sube cuando se crea o se manda un enlace, para volver a pedir la lista de activos. */
  const [linksVersion, setLinksVersion] = useState(0);
  const [qrLink, setQrLink] = useState<CreatedLink>();
  const [whatsappFallback, setWhatsappFallback] = useState<{ url: string; text: string }>();
  /** Mini ventana "¿A qué número?": se ve y se puede cambiar el número antes de abrir WhatsApp. */
  const [confirmingNumber, setConfirmingNumber] = useState(true);
  /** "Enviar a un médico": cualquier número, nunca se guarda en el expediente. */
  const [toPhysician, setToPhysician] = useState(false);
  const qrRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    Promise.all([operationsApi.deliveryOptions(studyId), operationsApi.deliveries(studyId)])
      .then(([nextOptions, deliveries]) => { setOptions(nextOptions); setHistory(deliveries); })
      .catch((requestError: Error) => setError(requestError.message))
      .finally(() => setBusy(false));
  }, [studyId]);

  useEffect(() => () => document.body.classList.remove('print-qr'), []);

  function toggle(channel: DeliveryChannel) {
    setChannels((current) => current.includes(channel) ? current.filter((item) => item !== channel) : [...current, channel]);
  }

  async function savePhone(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!options) return;
    const data = new FormData(event.currentTarget);
    const problem = phoneProblem(data.get('phone_country'), data.get('phone'));
    if (problem) { setError(problem); return; }
    setBusy(true); setError(''); setNotice('');
    try {
      await operationsApi.updatePatientPhone(options.patient_id, composePhone(data.get('phone_country'), data.get('phone')));
      setOptions(await operationsApi.deliveryOptions(studyId));
      setEditingPhone(false); setWhatsappFallback(undefined);
      setNotice('Teléfono guardado en el expediente del paciente.');
    } catch (requestError) {
      setError(errorText(requestError, 'No se pudo guardar el teléfono.'));
    } finally { setBusy(false); }
  }

  async function sendFromReception(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!options) return;
    const data = new FormData(event.currentTarget);
    const problem = phoneProblem(data.get('phone_country'), data.get('phone'));
    if (problem) { setError(problem); return; }
    const composed = composePhone(data.get('phone_country'), data.get('phone'));
    const number = whatsappDigits(composed);
    if (!number) { setError('Escribe un celular válido para WhatsApp.'); return; }
    const saveToPatient = data.get('save_phone') === 'on' && composed !== (options.phone ?? null);
    // Se abre la ventana antes de esperar a la API para que el navegador no la bloquee.
    const opened = window.open('', '_blank');
    setBusy(true); setError(''); setNotice(''); setWhatsappFallback(undefined);
    try {
      if (saveToPatient) {
        await operationsApi.updatePatientPhone(options.patient_id, composed);
        setOptions(await operationsApi.deliveryOptions(studyId));
      }
      const share = await operationsApi.createShare(studyId, 'reception_whatsapp', number);
      setLinksVersion((current) => current + 1);
      const text = resultsMessage(studyPublicLink(share, options.public_base_url), clinicName, isForeignNumber(number), options.patient_given_name);
      const url = receptionWhatsAppUrl(number, text);
      if (opened) { opened.opener = null; opened.location.href = url; }
      setNotice(`${opened ? 'Se abrió WhatsApp' : 'Mensaje listo'} para ${displayPhone(composed)}. Revísalo y presiona Enviar.${saveToPatient ? ' El número quedó guardado en el expediente.' : ''}`);
      setWhatsappFallback({ url, text });
      setConfirmingNumber(false);
    } catch (requestError) {
      opened?.close();
      setError(errorText(requestError, 'No se pudo crear el enlace del estudio.'));
    } finally { setBusy(false); }
  }

  async function sendToPhysician(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!options) return;
    const data = new FormData(event.currentTarget);
    const problem = phoneProblem(data.get('phone_country'), data.get('phone'));
    if (problem) { setError(problem); return; }
    const composed = composePhone(data.get('phone_country'), data.get('phone'));
    const number = whatsappDigits(composed);
    if (!number) { setError('Escribe el celular del médico.'); return; }
    const opened = window.open('', '_blank');
    setBusy(true); setError(''); setNotice(''); setWhatsappFallback(undefined);
    try {
      const share = await operationsApi.createShare(studyId, 'physician_whatsapp', number);
      setLinksVersion((current) => current + 1);
      const text = physicianMessage(studyPublicLink(share, options.public_base_url), clinicName, options.patient_given_name || 'su paciente', studyLabel, String(data.get('doctor_name') ?? ''));
      const url = receptionWhatsAppUrl(number, text);
      if (opened) { opened.opener = null; opened.location.href = url; }
      setNotice(`${opened ? 'Se abrió WhatsApp' : 'Mensaje listo'} para ${displayPhone(composed)}. El número no se guardó en el expediente.`);
      setWhatsappFallback({ url, text });
      setToPhysician(false);
    } catch (requestError) {
      opened?.close();
      setError(errorText(requestError, 'No se pudo crear el enlace del estudio.'));
    } finally { setBusy(false); }
  }

  async function showQr() {
    setBusy(true); setError(''); setNotice('');
    try {
      const share = await operationsApi.createShare(studyId, 'qr');
      setLinksVersion((current) => current + 1);
      setQrLink({ url: studyPublicLink(share, options?.public_base_url), expiresAt: share.expires_at });
    } catch (requestError) {
      setError(errorText(requestError, 'No se pudo crear el QR del estudio.'));
    } finally { setBusy(false); }
  }

  async function copy(text: string, done: string) {
    try { await navigator.clipboard.writeText(text); setNotice(done); } catch { setError('No se pudo copiar. Selecciona el texto y cópialo a mano.'); }
  }

  function printQr() {
    document.body.classList.add('print-qr');
    window.addEventListener('afterprint', () => document.body.classList.remove('print-qr'), { once: true });
    window.print();
  }

  async function downloadQr() {
    const svg = qrRef.current?.querySelector('svg');
    if (!svg) return;
    try { await downloadQrPng(svg, `QR estudio ${patientName ?? ''}`.trim() + '.png'); } catch (requestError) { setError(errorText(requestError, 'No se pudo descargar el QR.')); }
  }

  async function revoke(event: MouseEvent, channel: DeliveryChannel) {
    event.preventDefault(); event.stopPropagation(); setBusy(true); setError('');
    try {
      await operationsApi.revokeDeliveryConsent(studyId, channel);
      setOptions(await operationsApi.deliveryOptions(studyId));
      setNotice(channel === 'whatsapp' ? 'WhatsApp revocado: ya no se le mandarán resultados automáticos.' : `Consentimiento de ${channelLabel(channel)} revocado.`);
    } catch (requestError) {
      setError(errorText(requestError, 'No se pudo revocar el consentimiento.'));
    } finally { setBusy(false); }
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!options || !channels.length) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const deliveries = await operationsApi.deliverStudy(studyId, channels, consent, options.notice_version);
      setHistory([...deliveries, ...history]);
      setLinksVersion((current) => current + 1);
      setNotice(deliveries.every((item) => item.status === 'provider_accepted')
        ? 'Enviado. Todavía no sabemos si el paciente ya lo abrió.'
        : 'Un envío falló. Revisa el historial.');
      setChannels([]);
    } catch (requestError) {
      setError(errorText(requestError, 'No se pudo enviar el estudio.'));
    } finally { setBusy(false); }
  }

  const emailReady = Boolean(options?.email_configured && options.email_masked);
  const whatsappReady = Boolean(options?.whatsapp_configured && options.whatsapp_number);
  const selectedNeedsConsent = channels.some((channel) => channel === 'email' ? !options?.email_consented : !options?.whatsapp_consented);
  const phoneShown = displayPhone(options?.phone);

  return <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <section className="apollo-dialog delivery-dialog" role="dialog" aria-modal="true" aria-labelledby="delivery-title">
      <header><div><span className="panel-kicker">Entrega de resultados</span><h2 id="delivery-title">{patientName || 'Enviar estudio'}</h2><p>{studyLabel}</p></div><button className="icon-action" aria-label="Cerrar" onClick={onClose}>×</button></header>
      {busy && !options ? <div className="dialog-state">Consultando…</div> : options && <>
        <section className="delivery-phone" aria-label="Teléfono del paciente">
          {editingPhone ? <form className="delivery-phone-form" onSubmit={savePhone}>
            <PhoneField defaultPhone={options.phone} label="Teléfono del paciente" />
            <div className="dialog-actions"><button type="button" onClick={() => setEditingPhone(false)}>Cancelar</button><button className="primary-action" disabled={busy}>Guardar teléfono</button></div>
          </form> : <div className="delivery-phone-row">
            <span><small>WhatsApp del paciente</small><b>{phoneShown || 'Sin teléfono capturado'}</b>{options.phone && !options.whatsapp_number && <small className="text-warning">Revisa el número: no parece un celular válido.</small>}</span>
            {!confirmingNumber && <button type="button" className="secondary-action" onClick={() => { setToPhysician(false); setEditingPhone(true); }}>{options.phone ? 'Cambiar' : 'Agregar'}</button>}
          </div>}
          <p className={options.auto_send_enabled ? 'auto-send on' : 'auto-send off'}>
            {options.auto_send_enabled
              ? options.whatsapp_number ? 'Se le manda el enlace por WhatsApp en automático en cuanto el médico firme.' : 'El envío automático está prendido, pero falta un teléfono válido.'
              : 'Envío automático al firmar: apagado (falta conectar WhatsApp Business).'}
          </p>
        </section>

        {confirmingNumber && !editingPhone && !toPhysician && <form className="whatsapp-confirm" aria-label="Número para WhatsApp" onSubmit={(event) => void sendFromReception(event)}>
          <b>¿A qué número se manda?</b>
          <PhoneField defaultPhone={options.phone} label="Número de WhatsApp" />
          <label className="whatsapp-confirm-save"><input type="checkbox" name="save_phone" /> Si cambias el número, cambiarlo también en el expediente del paciente</label>
          <div className="dialog-actions"><button type="button" onClick={() => setConfirmingNumber(false)}>Ahora no</button><button className="primary-action" disabled={busy}>Abrir WhatsApp</button></div>
        </form>}

        <div className="delivery-actions">
          {!confirmingNumber && <button type="button" className="primary-action" disabled={busy} onClick={() => { setError(''); setConfirmingNumber(true); }} title="Revisa el número y abre el WhatsApp de esta computadora con el mensaje y el enlace listos">{desk === 'doctor' ? 'Enviar por WhatsApp' : 'Reenviar por WhatsApp de recepción'}</button>}
          <button type="button" className="secondary-action" disabled={busy} onClick={() => void showQr()}>QR del estudio</button>
          {!toPhysician && <button type="button" className="secondary-action" disabled={busy} onClick={() => { setError(''); setEditingPhone(false); setConfirmingNumber(false); setToPhysician(true); }}>Enviar a un médico</button>}
        </div>

        {toPhysician && <form className="whatsapp-confirm" aria-label="Enviar a un médico" onSubmit={(event) => void sendToPhysician(event)}>
          <b>Enviar a un médico</b>
          <input name="doctor_name" placeholder="Nombre del médico (opcional)" aria-label="Nombre del médico" maxLength={80} />
          <PhoneField label="WhatsApp del médico" placeholder="Celular del médico" />
          <small>Se manda desde el WhatsApp de esta computadora. Este número no se guarda en el expediente del paciente.</small>
          <div className="dialog-actions"><button type="button" onClick={() => setToPhysician(false)}>Cancelar</button><button className="primary-action" disabled={busy}>Abrir WhatsApp</button></div>
        </form>}


        {whatsappFallback && <div className="inline-notice info whatsapp-fallback">
          <span>Si WhatsApp no se abrió:</span>
          <a href={whatsappFallback.url} target="_blank" rel="noreferrer">Abrir WhatsApp</a>
          <button type="button" onClick={() => void copy(whatsappFallback.text, 'Mensaje copiado. Pégalo en el chat del paciente.')}>Copiar mensaje</button>
        </div>}

        {qrLink && <section className="qr-sheet" ref={qrRef} aria-label="QR del estudio">
          <div className="qr-sheet-print-title"><b>{clinicName}</b><span>{patientName}</span><span>{studyLabel}</span></div>
          <QrCode value={qrLink.url} title={`QR del estudio ${studyLabel}`} />
          <p>Escanea con la cámara del celular para ver tus resultados. Sirve hasta el {new Date(qrLink.expiresAt).toLocaleDateString('es-MX', { dateStyle: 'long' })}.</p>
          <output className="share-link">{qrLink.url}</output>
          <div className="qr-actions">
            <button type="button" onClick={printQr}>Imprimir</button>
            <button type="button" onClick={() => void downloadQr()}>Descargar imagen</button>
            <button type="button" onClick={() => void copy(qrLink.url, 'Enlace copiado.')}>Copiar enlace</button>
          </div>
        </section>}

        <details className="delivery-api">
          <summary>Enviar por correo o WhatsApp Business</summary>
          <form className="delivery-form" onSubmit={submit}>
            <p>Se manda un enlace que sirve por 5 años, sin imágenes ni diagnóstico en el mensaje.</p>
            <label className={!emailReady ? 'delivery-channel unavailable' : 'delivery-channel'}>
              <input type="checkbox" checked={channels.includes('email')} disabled={!emailReady} onChange={() => toggle('email')} />
              <span><b>Correo electrónico</b><small>{options.email_masked ?? 'Paciente sin correo'} · {options.email_configured ? 'Listo' : 'Correo no configurado'}</small></span>
              {options.email_consented && <button type="button" onClick={(event) => void revoke(event, 'email')}>Revocar</button>}
            </label>
            <label className={!whatsappReady ? 'delivery-channel unavailable' : 'delivery-channel'}>
              <input type="checkbox" checked={channels.includes('whatsapp')} disabled={!whatsappReady} onChange={() => toggle('whatsapp')} />
              <span><b>WhatsApp Business</b><small>{phoneShown || 'Paciente sin teléfono'} · {options.whatsapp_configured ? 'Listo' : 'WhatsApp Business no conectado'}</small></span>
              {options.whatsapp_consented && <button type="button" onClick={(event) => void revoke(event, 'whatsapp')}>Revocar</button>}
            </label>
            <label className="consent-check"><input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} required={selectedNeedsConsent} />Confirmo que el paciente autorizó a {clinicName} a enviar el enlace de su estudio por estos medios.</label>
            <button className="primary-action" disabled={busy || !channels.length || (!consent && selectedNeedsConsent)}>Enviar enlace</button>
          </form>
        </details>
      </>}
      {error && <div className="inline-notice error">{error}</div>}{notice && <div className="inline-notice success">{notice}</div>}
      {options && <ActiveLinks patientId={options.patient_id} version={linksVersion} onClosed={() => { setQrLink(undefined); setWhatsappFallback(undefined); }} />}
      <section className="delivery-history"><div className="panel-kicker">Historial de envíos</div>{history.map((item) => <div key={item.id}><span><b>{channelLabel(item.channel)}</b><small>{item.destination_masked} · {new Date(item.created_at).toLocaleString('es-MX')} · {deliveryOrigin(item.requested_by)}</small></span><i className={`status-pill ${item.status}`}>{item.status === 'provider_accepted' ? 'Enviado' : item.status === 'failed' ? 'Falló' : 'Pendiente'}</i></div>)}{!history.length && <p>Sin envíos registrados.</p>}</section>
    </section>
  </div>;
}
