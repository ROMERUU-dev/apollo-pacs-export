import { useEffect, useMemo, useRef, useState } from 'react';
import { operationsApi, type CashAccess, type CashMovement, type CashSession, type Currency, type ExchangeRate, type Patient, type Payment, type Quote, type TicketSettings } from '../../api/operations';
import { cashMovementLabel, cashSummary, moneyOrZero } from '../../domain/reception';
import { TicketPreview } from './TicketPreview';
import { PaymentPanel, type ChargeRequest } from './PaymentPanel';
import { ChargeDone, type TicketState } from './ChargeDone';
import { chargeReceipt, quoteFolio } from './chargeReceipt';
import { useTicketPrinter } from './useTicketPrinter';
import { FRESH_AUTHENTICATION_MESSAGE } from '../../api/client';
import { apolloReauthenticateURL } from '../../auth';

const money = (value: string | number, currency = 'MXN') => new Intl.NumberFormat('es-MX', { style: 'currency', currency }).format(Number(value));
type CashTab = 'operation' | 'movements' | 'open-close' | 'settings';

export const isChargeableQuote = (status: string) => status !== 'paid' && status !== 'cancelled';
/** What the patient owes for the quote now: cancelled studies no longer count. */
export const quoteChargeMxn = (quote: Quote) => Number(quote.payable_mxn ?? quote.total_mxn);
const isCancelledLine = (quote: Quote, lineId: string) => !!quote.cancelled_line_ids?.includes(lineId);
const lineNames = (quote: Quote) => quote.lines.map((line) => isCancelledLine(quote, line.id) ? `${line.name_snapshot} (cancelado)` : line.name_snapshot);

/** The quote as it was left after charging, and the payment when there was one. */
export interface ChargeResult { quote: Quote; payment?: Payment }

export function CashModule({ needsReauth = false, access, open, quotes, patients, movements, payments, quotePayments, activeRate, busy, onUnlock, onLock, onOpen, onCharge, onMovement, onRefund, onClose, onOpenDrawer, onPrepareDrawer, onCashCollected }: {
  needsReauth?: boolean; access?: CashAccess; open?: CashSession; quotes: Quote[]; patients: Patient[]; movements: CashMovement[]; payments: Payment[];
  /** Every payment of every session: a quote partly paid in an earlier session keeps only its real balance. */
  quotePayments?: Payment[]; activeRate?: ExchangeRate; busy: boolean;
  onUnlock: () => Promise<void>; onLock: () => Promise<void>; onOpen: (mxn: string, usd: string) => Promise<void>;
  /** Resolves to undefined when it could not be charged (the page already shows why). */
  onCharge: (request: ChargeRequest) => Promise<ChargeResult | undefined>;
  onMovement: (kind: 'deposit' | 'withdrawal', currency: Currency, amount: string) => Promise<void>;
  /** Gives back in cash what was collected for a study cancelled after payment. */
  onRefund?: (quoteId: string) => Promise<void>;
  onClose: (mxn: string, usd: string) => Promise<void>;
  onOpenDrawer?: () => Promise<void>;
  /** Opens the drawer before counting, so the cashier counts with the drawer open. Absent outside the Mac app. */
  onPrepareDrawer?: (reason: 'cash_opening' | 'cash_closing') => Promise<void>;
  /** Opens the drawer once a cash payment is registered. Resolves to why it did not open, if so. Never called for cards. */
  onCashCollected?: () => Promise<string | undefined>;
}) {
  const [tab, setTab] = useState<CashTab>('operation');
  const [drawerOpenedFor, setDrawerOpenedFor] = useState<'cash_opening' | 'cash_closing'>();
  const countReady = (reason: 'cash_opening' | 'cash_closing') => !onPrepareDrawer || drawerOpenedFor === reason;
  const prepare = (reason: 'cash_opening' | 'cash_closing') => <div className="drawer-first"><p>Primero se abre el cajón para contar el efectivo; después capturas el total.</p><button type="button" className="primary-action" disabled={busy} onClick={async () => { await onPrepareDrawer?.(reason); setDrawerOpenedFor(reason); }}>{reason === 'cash_opening' ? 'Abrir cajón para contar fondo' : 'Abrir cajón para el corte'}</button></div>;
  // Any quote not yet paid or cancelled is chargeable, including ones already scheduled to the worklist.
  const pending = quotes.filter((quote) => isChargeableQuote(quote.status) && !(quote.payable_mxn != null && Number(quote.payable_mxn) === 0 && !!quote.cancelled_line_ids?.length));
  const [selectedId, setSelectedId] = useState('');
  const [done, setDone] = useState<ChargeResult & { settings?: TicketSettings; isReprint?: boolean; undo?: Record<string, string> }>();
  const [ticket, setTicket] = useState<TicketState>({ state: 'manual' });
  const [drawerProblem, setDrawerProblem] = useState<string>();
  const printer = useTicketPrinter(); const ticketRun = useRef(0);
  const refunds = quotes.filter((quote) => Number(quote.refund_due_mxn ?? 0) > 0);
  const paidFor = (quoteId: string) => (quotePayments ?? payments).filter((item) => item.quote_id === quoteId).reduce((sum, item) => sum + Number(item.applied_mxn), 0);
  const selected = pending.find((quote) => quote.id === selectedId); const patient = patients.find((item) => item.id === selected?.patient_id);
  const summary = useMemo(() => cashSummary(movements, payments), [movements, payments]);

  if (!access?.unlocked) return <section className="cash-lock"><div className="cash-icon">🔒</div><h2>Caja protegida</h2><p>Apertura, efectivo, movimientos y cortes requieren una sesión temporal adicional.</p>{needsReauth ? <><div className="inline-notice warning" role="alert">{FRESH_AUTHENTICATION_MESSAGE}</div><a className="primary-action" href={apolloReauthenticateURL('/recepcion')}>Escribir contraseña</a></> : <button className="primary-action" disabled={busy} onClick={() => void onUnlock()}>Verificar acceso a Caja</button>}<small>No se almacena ninguna contraseña en el frontend.</small></section>;

  const nav = <nav className="cash-subtabs">{([['operation', 'Operación'], ['movements', 'Movimientos'], ['open-close', 'Apertura / Cierre'], ['settings', 'Configuración']] as const).map(([key, label]) => <button key={key} className={tab === key ? 'active' : ''} onClick={() => setTab(key)}>{label}</button>)}<button className="cash-lock-action" onClick={() => void onLock()}>Bloquear</button></nav>;

  if (!open) return <section className="cash-module">{nav}{access.mode === 'development_bypass' && <div className="inline-notice warning">Modo desarrollo: este desbloqueo no equivale a reautenticación productiva.</div>}{tab === 'open-close' ? <section className="cash-closed"><div className="cash-icon">▣</div><h2>Caja cerrada</h2><p>Captura los fondos físicos separados. Esta acción inicia la sesión operativa.</p>{countReady('cash_opening') ? <form onSubmit={(event) => { event.preventDefault(); const data = new FormData(event.currentTarget); setDrawerOpenedFor(undefined); void onOpen(moneyOrZero(data.get('mxn')), moneyOrZero(data.get('usd'))); }}><label>Fondo MXN<input name="mxn" defaultValue="0" type="number" min="0" step=".01" /></label><label>Fondo USD<input name="usd" defaultValue="0" type="number" min="0" step=".01" /></label><button className="primary-action" disabled={busy}>Abrir caja</button></form> : prepare('cash_opening')}</section> : tab === 'settings' ? <TicketSettingsPanel /> : <div className="empty-detail cash-empty"><h2>Caja cerrada</h2><p>La apertura está disponible únicamente en Apertura / Cierre.</p></div>}</section>;

  const receiptFor = (result: ChargeResult, settings: TicketSettings, logoReference?: string) => {
    const { quote, payment } = result;
    const earlierPayments = (quotePayments ?? payments).filter((item) => item.quote_id === quote.id && item.id !== payment?.id && (!payment || item.created_at < payment.created_at));
    return chargeReceipt({ settings, quote, payment, earlierPayments, patient: patients.find((item) => item.id === quote.patient_id), logoReference });
  };
  async function printTicket(result: ChargeResult, settings: TicketSettings) {
    if (!printer.inMacApp) { window.print(); return; }
    const run = ticketRun.current;
    const update = (next: TicketState) => { if (run === ticketRun.current) setTicket(next); };
    update({ state: 'printing' });
    try { await printer.print((logoReference) => receiptFor(result, settings, logoReference)); update({ state: 'sent' }); }
    catch (error) { update({ state: 'failed', message: error instanceof Error ? error.message : undefined }); }
  }
  /** Shows the ticket. In the Mac app a real charge also prints by itself. */
  async function showTicket(result: ChargeResult, extra: { isReprint?: boolean; undo?: Record<string, string> } = {}) {
    const run = ++ticketRun.current;
    setTicket({ state: 'manual' }); setDrawerProblem(undefined); setDone({ ...result, ...extra }); setSelectedId(''); setTab('operation');
    try {
      const settings = await operationsApi.ticketSettings();
      if (run !== ticketRun.current) return;
      setDone({ ...result, ...extra, settings });
      if (result.payment && !extra.isReprint && printer.inMacApp) await printTicket(result, settings);
    } catch (error) { if (run === ticketRun.current) setTicket({ state: 'failed', message: error instanceof Error ? error.message : undefined }); }
  }
  async function charge(request: ChargeRequest) {
    const result = await onCharge(request);
    if (!result) return;
    // Nothing was collected: a wrong tap can still be taken back.
    const undo = request.prices && !request.payment && !(quotePayments ?? payments).some((item) => item.quote_id === request.quote.id)
      ? Object.fromEntries(Object.keys(request.prices).map((id) => { const line = request.quote.lines.find((item) => item.id === id)!; return [id, line.net_mxn ?? line.line_total_mxn]; })) : undefined;
    const shown = showTicket(result, { undo });
    // Not awaited before the ticket: a drawer that does not answer must not hold back a registered charge.
    if (result.payment && request.payment?.method === 'cash') {
      const run = ticketRun.current;
      void onCashCollected?.().then((problem) => { if (run === ticketRun.current) setDrawerProblem(problem); });
    }
    await shown;
  }
  async function undoFree(quote: Quote, prices: Record<string, string>) {
    if (await onCharge({ quote, prices })) { closeDone(); setSelectedId(quote.id); }
  }
  function closeDone() { ticketRun.current += 1; setDone(undefined); }
  return <section className="cash-module">{nav}{access.mode === 'development_bypass' && <div className="inline-notice warning">Modo desarrollo: este desbloqueo no equivale a reautenticación productiva.</div>}
    <header className="cash-status-bar"><span className="cash-open"><i /> Caja abierta</span><span>Apertura <b>{new Date(open.opened_at).toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' })}</b></span><span>Fondo <b>{money(open.opening_mxn)}</b> / <b>{money(open.opening_usd, 'USD')}</b></span><span>Efectivo <b className="positive">{money(open.physical_mxn)}</b> / <b className="positive">{money(open.physical_usd, 'USD')}</b></span>{onOpenDrawer && <button type="button" className="secondary-action open-drawer-action" disabled={busy} onClick={() => void onOpenDrawer()}>Abrir cajón</button>}</header>
    {tab === 'operation' && <><div className="cash-summary"><article><small>Ingresos en efectivo</small><b>{money(summary.ingresos)}</b></article><article><small>Egresos y cambio</small><b>{money(summary.egresos)}</b></article><article><small>Pagos con tarjeta</small><b>{money(summary.tarjetas)}</b></article><article><small>Pendientes</small><b>{pending.length}</b></article></div><div className="cash-workspace operation-only">
      <aside className="receivables">{refunds.length > 0 && <><div className="panel-kicker">DEVOLUCIONES PENDIENTES</div>{refunds.map((quote) => { const p = patients.find((item) => item.id === quote.patient_id); return <div className="refund-due" key={quote.id}><strong>{p ? `${p.last_name}, ${p.first_name}` : 'Cotización de mostrador'}</strong><span>Estudio cancelado después de pagar · Folio {quote.id.slice(0, 8).toUpperCase()}</span><button type="button" className="secondary-action" disabled={busy || !onRefund} onClick={() => void onRefund?.(quote.id)}>Registrar devolución de {money(quote.refund_due_mxn ?? 0)}</button></div>; })}<div className="refund-gap" /></>}<div className="panel-kicker">POR COBRAR</div>{pending.map((quote) => { const p = patients.find((item) => item.id === quote.patient_id); return <button className={selectedId === quote.id ? 'selected' : ''} key={quote.id} onClick={() => { closeDone(); setSelectedId(quote.id); }}><strong>{p ? `${p.last_name}, ${p.first_name}` : 'Cotización de mostrador'}</strong><span>{lineNames(quote).join(', ')}</span><small>Folio {quote.id.slice(0, 8).toUpperCase()}{paidFor(quote.id) > 0 ? ` · abonado ${money(paidFor(quote.id))}` : ''}</small><b>{money(Math.max(0, quoteChargeMxn(quote) - paidFor(quote.id)))}</b></button>; })}{!pending.length && <div className="empty-compact">No hay saldos pendientes.</div>}</aside>
      <article className="payment-panel"><div className="panel-kicker">NUEVO COBRO</div>{done ? <ChargeDone receipt={done.settings && receiptFor(done, done.settings)} settings={done.settings} ticket={ticket} drawerProblem={drawerProblem} isReprint={done.isReprint} busy={busy} onPrint={() => { if (done.settings) void printTicket(done, done.settings); }} onUndo={done.undo && (() => void undoFree(done.quote, done.undo!))} onNext={closeDone} />
        : selected ? <PaymentPanel key={selected.id} quote={selected} patient={patient} chargeMxn={quoteChargeMxn(selected)} paidMxn={paidFor(selected.id)} activeRate={activeRate} busy={busy} onCharge={(request) => void charge(request)} />
        : <div className="empty-detail">Selecciona una cotización pendiente.</div>}</article>
    </div></>}
    {tab === 'movements' && <section className="cash-ledger standalone-ledger"><div className="panel-kicker">MOVIMIENTOS DE LA SESIÓN</div><form className="movement-form" onSubmit={(event) => { event.preventDefault(); const form = event.currentTarget; const data = new FormData(form); void onMovement(String(data.get('kind')) as 'deposit' | 'withdrawal', String(data.get('currency')) as Currency, String(data.get('amount'))).then(() => form.reset()); }}><select name="kind"><option value="deposit">Entrada</option><option value="withdrawal">Egreso</option></select><select name="currency"><option>MXN</option><option>USD</option></select><input name="amount" type="number" min=".01" step=".01" placeholder="Monto" required /><button disabled={busy}>Registrar</button></form><div className="movement-list">{movements.map((item) => <div key={item.id}><span>{cashMovementLabel(item.kind)}<small>{new Date(item.created_at).toLocaleTimeString('es-MX')} · {item.currency}</small></span><b>{money(item.amount, item.currency)}</b></div>)}{!movements.length && <div className="empty-compact">Sin movimientos.</div>}</div>
      <div className="session-payments"><div className="panel-kicker">Cobros de esta caja</div><div className="movement-list">{payments.map((item) => { const quote = quotes.find((entry) => entry.id === item.quote_id); const p = patients.find((entry) => entry.id === quote?.patient_id); return <div key={item.id}><span>{p ? `${p.last_name}, ${p.first_name}` : 'Mostrador'}<small>{new Date(item.created_at).toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' })} · Folio {quoteFolio(item.quote_id)}</small></span><b>{money(item.applied_mxn)}</b>{quote && <button type="button" className="secondary-action" onClick={() => void showTicket({ quote, payment: item }, { isReprint: true })}>Ver ticket</button>}</div>; })}{!payments.length && <div className="empty-compact">Sin cobros.</div>}</div></div></section>}
    {tab === 'open-close' && <footer className="cash-close"><div><div className="panel-kicker">CORTE DE CAJA</div><p>Esperado: <b>{money(open.physical_mxn)}</b> y <b>{money(open.physical_usd, 'USD')}</b></p></div>{countReady('cash_closing') ? <form onSubmit={(event) => { event.preventDefault(); const data = new FormData(event.currentTarget); setDrawerOpenedFor(undefined); void onClose(moneyOrZero(data.get('mxn')), moneyOrZero(data.get('usd'))); }}><label>Conteo final MXN<input name="mxn" type="number" min="0" step=".01" required /></label><label>Conteo final USD<input name="usd" type="number" min="0" step=".01" required /></label><button className="danger-action" disabled={busy}>Cerrar y generar corte</button></form> : prepare('cash_closing')}</footer>}
    {tab === 'settings' && <TicketSettingsPanel />}
    <p className="integration-note">El ticket no es comprobante fiscal.</p>
  </section>;
}

function TicketSettingsPanel() {
  const [value, setValue] = useState<TicketSettings>(); const [notice, setNotice] = useState('');
  useEffect(() => { operationsApi.ticketSettings().then(setValue).catch((e: Error) => setNotice(e.message)); }, []);
  if (!value) return <div className="dialog-state">{notice || 'Cargando configuración…'}</div>;
  const update = (key: keyof TicketSettings, next: string | boolean) => setValue({ ...value, [key]: next });
  const flags: Array<[keyof TicketSettings, string]> = [['show_logo', 'Mostrar logo'], ['show_folio', 'Mostrar folio'], ['show_patient', 'Mostrar paciente'], ['show_studies', 'Mostrar estudios'], ['show_line_prices', 'Precio por estudio'], ['show_subtotal', 'Subtotal'], ['show_total', 'Total'], ['show_currency', 'Moneda'], ['show_exchange_rate', 'Tipo de cambio'], ['show_payment_method', 'Forma de pago']];
  return <div className="ticket-settings"><form onSubmit={(event) => { event.preventDefault(); const { id, updated_at, updated_by, ...payload } = value; void operationsApi.saveTicketSettings(payload).then((saved) => { setValue(saved); setNotice('Configuración guardada.'); }).catch((e: Error) => setNotice(e.message)); }}><div className="panel-kicker">CONFIGURACIÓN DE TICKET</div><label>Nombre comercial<input value={value.commercial_name} onChange={(e) => update('commercial_name', e.target.value)} required /></label><div className="field-pair"><label>Razón social<input value={value.legal_name ?? ''} onChange={(e) => update('legal_name', e.target.value)} /></label><label>RFC<input value={value.tax_id ?? ''} onChange={(e) => update('tax_id', e.target.value)} /></label></div><label>Dirección<input value={value.address ?? ''} onChange={(e) => update('address', e.target.value)} /></label><label>Teléfono<input value={value.phone ?? ''} onChange={(e) => update('phone', e.target.value)} /></label><label>Texto de encabezado<textarea value={value.header_text ?? ''} onChange={(e) => update('header_text', e.target.value)} /></label><label>Texto de pie<textarea value={value.footer_text ?? ''} onChange={(e) => update('footer_text', e.target.value)} /></label><label>Mensaje final<textarea value={value.final_message ?? ''} onChange={(e) => update('final_message', e.target.value)} /></label><div className="ticket-flags">{flags.map(([key, label]) => <label key={key}><input type="checkbox" checked={Boolean(value[key])} onChange={(e) => update(key, e.target.checked)} />{label}</label>)}</div><label>Ancho de papel<select value={value.paper_width} onChange={(e) => update('paper_width', e.target.value)}><option value="58mm">58 mm</option><option value="80mm">80 mm</option><option value="letter">Carta / impresora normal</option></select></label><button className="primary-action">Guardar configuración</button>{notice && <small>{notice}</small>}</form><TicketPreview value={value} /></div>;
}
