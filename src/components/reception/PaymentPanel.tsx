import { useState, type FormEvent } from 'react';
import { Banknote, CreditCard } from 'lucide-react';
import type { Currency, ExchangeRate, Patient, Quote } from '../../api/operations';
import { fromCents, listPrices, onlyLine, suggestedCash, sumPrices, toCents, withPercentOff, withTotal, type LinePrices, type PricedLine } from '../../domain/charge';
import { paymentPreview } from '../../domain/reception';
import { quoteFolio } from './chargeReceipt';
import './payment.css';

const money = (value: number, currency: Currency = 'MXN') => new Intl.NumberFormat('es-MX', { style: 'currency', currency }).format(value);
const PERCENTS = [50, 100];

export interface ChargeRequest {
  quote: Quote;
  /** Final price of each study in pesos. Only sent when it changed. */
  prices?: Record<string, string>;
  /** Absent when there is nothing to collect. */
  payment?: { amount: string; currency: Currency; method: 'cash' | 'card' };
}

/** Collects one quote. Mount it with key={quote.id}: everything typed here belongs to that quote. */
export function PaymentPanel({ quote, patient, chargeMxn, paidMxn, activeRate, busy, onCharge }: {
  quote: Quote; patient?: Patient;
  /** What the patient owes for the whole quote, and what was already paid towards it. */
  chargeMxn: number; paidMxn: number;
  activeRate?: ExchangeRate; busy: boolean; onCharge: (request: ChargeRequest) => void;
}) {
  const isCancelled = (id: string) => !!quote.cancelled_line_ids?.includes(id);
  const active = quote.lines.filter((line) => !isCancelled(line.id));
  const lines: PricedLine[] = active.map((line) => ({ id: line.id, base: toCents(line.line_total_mxn) }));
  const current: LinePrices = Object.fromEntries(active.map((line) => [line.id, toCents(line.net_mxn ?? line.line_total_mxn)]));
  // A payer's share makes the amount to collect differ from the sum of prices: no discounts there.
  const canDiscount = active.length > 0 && active.every((line) => line.net_mxn != null) && sumPrices(current) === toCents(chargeMxn);
  const notScheduled = active.some((line) => line.net_mxn === null);

  const [prices, setPrices] = useState<LinePrices>(current);
  const [agreed, setAgreed] = useState('');
  /** Prices before typing an agreed amount: says which studies share it, and what to go back to. */
  const [beforeAgreed, setBeforeAgreed] = useState<LinePrices>(current);
  /** undefined = the exact balance, following the price as it changes. */
  const [typed, setTyped] = useState<string>();
  const [currency, setCurrency] = useState<Currency>('MXN');

  const paid = toCents(paidMxn);
  const total = canDiscount ? sumPrices(prices) : toCents(chargeMxn);
  const tooLow = total < paid;
  const debt = Math.max(0, total - paid) / 100;
  const rate = activeRate ? Number(activeRate.mxn_per_usd) : undefined;
  const missingRate = currency === 'USD' && !rate;
  const exact = currency === 'MXN' ? debt : rate ? Math.ceil(debt / rate * 100 - 1e-6) / 100 : 0;
  const received = typed ?? exact.toFixed(2);
  const amount = Number(received) || 0;
  const { receivedMxn, changeMxn } = paymentPreview(amount, debt, currency, 'cash', rate);
  const pending = Math.max(0, debt - receivedMxn);
  const isPartial = pending >= 0.005;
  // A card is never charged more than the balance, even if the cashier had tapped a bill.
  const cardAmount = Math.min(amount > 0 ? amount : exact, exact);
  const free = debt === 0 && !tooLow;
  const changed = canDiscount && lines.some((line) => prices[line.id] !== current[line.id]);
  const discount = lines.reduce((sum, line) => sum + line.base, 0) - sumPrices(prices);

  function reprice(next: LinePrices, keepAgreed = false) { setPrices(next); setTyped(undefined); if (!keepAgreed) setAgreed(''); }
  const samePrices = (other: LinePrices) => lines.every((line) => prices[line.id] === other[line.id]);
  const hasPercent = (percent: number) => !agreed && discount > 0 && (percent === 100 ? sumPrices(prices) === 0
    : lines.some((line) => prices[line.id] > 0) && lines.every((line) => prices[line.id] === 0 || prices[line.id] === Math.round(line.base * (100 - percent) / 100)));

  function charge(method: 'cash' | 'card') {
    if (busy || tooLow) return;
    const value = method === 'card' ? cardAmount : amount;
    if (!free && !(value > 0)) return;
    onCharge({
      quote,
      ...(changed ? { prices: Object.fromEntries(lines.map((line) => [line.id, fromCents(prices[line.id])])) } : {}),
      ...(free ? {} : { payment: { amount: value.toFixed(2), currency, method } }),
    });
  }
  function submit(event: FormEvent) { event.preventDefault(); charge('cash'); }

  return <form className="pay" onSubmit={submit}>
    <div className="payment-identity"><strong>{patient ? `${patient.last_name}, ${patient.first_name}` : 'Mostrador'}</strong><small>Folio {quoteFolio(quote.id)}{paidMxn > 0 ? ` · abonado ${money(paidMxn)}` : ''}</small></div>

    <ul className="pay-lines">{quote.lines.map((line) => {
      if (isCancelled(line.id)) return <li key={line.id} className="off"><span>{line.name_snapshot} (cancelado)</span></li>;
      const base = toCents(line.line_total_mxn); const price = canDiscount ? prices[line.id] : base;
      return <li key={line.id} className={price === 0 && base > 0 ? 'off' : ''}>
        <span>{line.name_snapshot}</span>
        {canDiscount && lines.length > 1 && <button type="button" className={samePrices(onlyLine(lines, line.id)) ? 'active' : ''} aria-label={`Cobrar solo ${line.name_snapshot}`} disabled={busy} onClick={() => reprice(onlyLine(lines, line.id))}>Cobrar solo este</button>}
        <b>{price !== base && <s>{money(base / 100)}</s>}{price === 0 && base > 0 ? 'Sin cobro' : money(price / 100)}</b>
      </li>;
    })}</ul>

    <div className="pay-totals">
      <div><b data-testid="pay-total">{money(debt)}</b><span>{paidMxn > 0 ? 'Saldo' : 'Total'}</span></div>
      {isPartial && !free ? <div className="pending"><b data-testid="pay-change">{money(pending)}</b><span>Queda por pagar</span></div>
        : <div className={changeMxn > 0 ? 'change' : ''}><b data-testid="pay-change">{money(changeMxn)}</b><span>Cambio</span></div>}
    </div>

    {!free && <div className="pay-cash">
      <label htmlFor="pay-received">Efectivo recibido</label>
      <div className="pay-row">
        <input id="pay-received" value={received} onFocus={(event) => event.target.select()} onChange={(event) => setTyped(event.target.value)} type="number" inputMode="decimal" min=".01" step=".01" required />
        <select aria-label="Moneda" value={currency} onChange={(event) => { setCurrency(event.target.value as Currency); setTyped(undefined); }}><option value="MXN">Pesos</option><option value="USD">Dólares</option></select>
        <button className="payment-submit" disabled={busy || missingRate || tooLow || !(amount > 0)}><Banknote size={18} aria-hidden="true" />{isPartial ? 'Registrar abono' : 'Cobrar'}</button>
      </div>
      <div className="pay-bills" role="group" aria-label="Con cuánto paga">{[exact, ...suggestedCash(exact, currency)].filter((value) => value > 0).map((value, index) => <button type="button" key={value} className={amount === value ? 'active' : ''} disabled={busy} onClick={() => setTyped(value.toFixed(2))}>
        <b>{money(value, currency)}</b><small>{index === 0 ? 'Exacto' : `Cambio ${money(paymentPreview(value, debt, currency, 'cash', rate).changeMxn)}`}</small>
      </button>)}</div>
      {currency === 'USD' && <p className="conversion-note">{rate ? `Tipo de cambio: 1 USD = ${rate} MXN. El cambio se da en pesos.` : 'Falta el tipo de cambio. Captúralo en Configuración.'}</p>}
    </div>}

    {canDiscount && <div className="pay-discounts" role="group" aria-label="Descuento">
      <span>Descuento</span>
      <button type="button" className={discount === 0 ? 'active' : ''} disabled={busy} onClick={() => reprice(listPrices(lines))}>Ninguno</button>
      {PERCENTS.map((percent) => <button type="button" key={percent} className={hasPercent(percent) ? 'active' : ''} disabled={busy} onClick={() => reprice(withPercentOff(lines, prices, percent))}>{percent}%</button>)}
      <label>Cobrar solo $<input aria-label="Cobrar solo esta cantidad" value={agreed} onChange={(event) => {
        const text = event.target.value; const from = agreed === '' ? prices : beforeAgreed;
        setBeforeAgreed(from); setAgreed(text);
        reprice(text === '' ? from : withTotal(lines, from, paid + toCents(text)), true);
      }} onKeyDown={(event) => { if (event.key === 'Enter') event.preventDefault(); }} type="number" inputMode="decimal" min="0" step=".01" placeholder="200" disabled={busy} /></label>
    </div>}
    {notScheduled && <p className="conversion-note">Para dar descuento, primero agenda la orden.</p>}
    {tooLow && <div className="inline-notice error" role="alert">Ya se abonaron {money(paidMxn)}. El precio no puede quedar abajo de eso.</div>}

    {free ? <button className="payment-submit pay-wide" disabled={busy}>Registrar sin cobro</button>
      : <button type="button" className="pay-card pay-wide" disabled={busy || missingRate || tooLow || !(cardAmount > 0)} onClick={() => charge('card')}><CreditCard size={18} aria-hidden="true" />Cobrar {money(cardAmount, currency)} con tarjeta</button>}
  </form>;
}
