import type { ReceiptDocument } from '@apollo/receipt-core';
import type { TicketSettings } from '../../api/operations';
import ticketLogoURL from '../../assets/radiodiagnostico-ticket.png';

const money = (value: { amount: string; currency: string }) => new Intl.NumberFormat('es-MX', { style: 'currency', currency: value.currency }).format(Number(value.amount));

/** The ticket of a real charge on screen; window.print() prints only this. */
export function ReceiptPaper({ receipt, settings }: { receipt: ReceiptDocument; settings: TicketSettings }) {
  const { facility } = receipt;
  return <aside className={`ticket-preview charge-ticket paper-${settings.paper_width}`} aria-label="Ticket">
    {settings.show_logo && <img className="ticket-logo" src={ticketLogoURL} alt="" />}
    <h3>{facility.name}</h3>
    {facility.legalName && <p>{facility.legalName}</p>}{facility.taxId && <p>RFC {facility.taxId}</p>}
    {facility.address && <p>{facility.address}</p>}{facility.phone && <p>Tel. {facility.phone}</p>}
    {receipt.header?.lines.map((line) => <p key={line}>{line}</p>)}
    <p>{receipt.reference && `Folio ${receipt.reference} · `}{new Date(receipt.issuedAt).toLocaleString('es-MX', { dateStyle: 'short', timeStyle: 'short' })}</p><hr />
    {receipt.lines.map((line, index) => <div className="row" key={index}><span>{line.description}</span><b>{settings.show_line_prices ? money(line.total) : ''}</b></div>)}
    {settings.show_subtotal && receipt.adjustments.length > 0 && <div className="row"><span>Subtotal</span><b>{money(receipt.subtotal)}</b></div>}
    {receipt.adjustments.map((item) => <div className="row" key={item.label}><span>{item.label}</span><b>-{money(item.amount)}</b></div>)}
    {settings.show_total && <div className="row total"><span>Total</span><b>{money(receipt.total)}</b></div>}
    {receipt.payments.map((item, index) => <div className="row" key={index}><span>{item.label}{item.amount.currency === 'USD' ? ' (USD)' : ''}</span><b>{money(item.amount)}</b></div>)}
    {receipt.change && <div className="row"><span>Cambio</span><b>{money(receipt.change)}</b></div>}
    {receipt.footer && <footer>{receipt.footer.lines.map((line) => <p key={line}>{line}</p>)}</footer>}
  </aside>;
}

export type TicketState = { state: 'printing' | 'sent' | 'failed' | 'manual'; message?: string };

/** What the cashier sees right after charging: the change to give back and the ticket. */
export function ChargeDone({ receipt, settings, ticket, drawerProblem, isReprint = false, busy, onPrint, onUndo, onNext }: {
  receipt?: ReceiptDocument; settings?: TicketSettings; ticket: TicketState; drawerProblem?: string; isReprint?: boolean; busy: boolean;
  onPrint: () => void; onUndo?: () => void; onNext: () => void;
}) {
  const free = !!receipt && Number(receipt.total.amount) === 0;
  return <section className="charge-done" aria-live="polite">
    <h3>{isReprint ? 'Ticket' : free ? 'Registrado sin cobro' : 'Cobro registrado'}</h3>
    {!isReprint && receipt?.change && <div className="charge-change"><span>Entrega de cambio</span><b>{money(receipt.change)}</b></div>}
    {ticket.state === 'printing' && <p>Imprimiendo ticket…</p>}
    {ticket.state === 'sent' && <p>Ticket enviado a la impresora.</p>}
    {ticket.state === 'failed' && <div className="inline-notice error" role="alert">El ticket no salió. {ticket.message}</div>}
    {drawerProblem && <div className="inline-notice error" role="alert">{drawerProblem}</div>}
    <div className="charge-actions">
      <button type="button" className="primary-action" onClick={onNext}>{isReprint ? 'Cerrar' : 'Siguiente cobro'}</button>
      <button type="button" className="secondary-action" disabled={ticket.state === 'printing' || !receipt} onClick={onPrint}>{ticket.state === 'sent' ? 'Imprimir otra vez' : 'Imprimir ticket'}</button>
      {onUndo && <button type="button" className="secondary-action" disabled={busy} onClick={onUndo}>Deshacer</button>}
    </div>
    {receipt && settings && <ReceiptPaper receipt={receipt} settings={settings} />}
  </section>;
}
