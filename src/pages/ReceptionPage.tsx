import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Search, Settings } from 'lucide-react';
import { isFreshAuthenticationError, potentialDuplicateCandidates } from '../api/client';
import { getStudies, type StudySummary } from '../api/studies';
import { operationsApi, type CashAccess, type CashMovement, type CashSession, type CatalogItem, type ExchangeRate, type Order, type OfferingComponent, type Patient, type Payment, type Quote } from '../api/operations';
import { CashModule, type ChargeRequest, type ChargeResult, OfferingComponentsDialog, OrderManagementDialog, QuotePatientDialog, ReceptionStudies, ReferringPhysicianField, ReferringPhysiciansDirectory, UnassignedStudiesTray, ViewerMessages } from '../components/reception';
import { unassignedStudiesApi } from '../api/unassignedStudies';
import { viewerMessagesApi } from '../api/viewerMessages';
import { PhoneField, composePhone, phoneProblem } from '../components/reception/PhoneField';
import { BirthDateField, birthDateProblem, parseBirthDate } from '../components/reception/BirthDateField';
import { OperationalWorklistTable } from '../components/worklist';
import { useAutoDismissNotice } from '../hooks/useAutoDismissNotice';
import { useOperationalWorklist } from '../hooks/useOperationalWorklist';
import { catalogTotalMxn, foldText, orderStatusLabel, patientListName } from '../domain/reception';
import { DeviceSettingsPanel, DeviceStatusPanel, openCashDrawerFor, useDesktopPlatform, type CashDrawerEvent } from '../platform/desktop';

type Tab = 'catalog' | 'worklist' | 'orders' | 'studies' | 'physicians' | 'unassigned' | 'messages' | 'cash' | 'settings';
const tabLabels: Record<Tab, string> = { catalog: 'Catálogo', worklist: 'Worklist', orders: 'Órdenes', studies: 'Estudios', physicians: 'Médicos referentes', unassigned: 'Sin paciente', messages: 'Recados', cash: 'Caja', settings: 'Configuración' };
const msg = (error: unknown) => error instanceof Error ? error.message : 'No se pudo completar la operación.';
/** Brings the reception view back to its top: the window and any panel inside it that scrolled. */
function scrollReceptionToTop(root: HTMLElement | null) {
  window.scrollTo({ top: 0, behavior: 'smooth' });
  if (!root) return;
  root.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
  for (const element of [root, ...Array.from(root.querySelectorAll<HTMLElement>('*'))]) {
    if (element.scrollTop > 0) element.scrollTo?.({ top: 0, behavior: 'smooth' });
  }
}
const money = (value: string | number, currency = 'MXN') => new Intl.NumberFormat('es-MX', { style: 'currency', currency }).format(Number(value));

export function ReceptionPage() {
  const [tab, setTab] = useState<Tab>('catalog');
  const [patients, setPatients] = useState<Patient[]>([]); const [orders, setOrders] = useState<Order[]>([]);
  const [catalog, setCatalog] = useState<CatalogItem[]>([]); const [rates, setRates] = useState<ExchangeRate[]>([]);
  const [quotes, setQuotes] = useState<Quote[]>([]); const [cash, setCash] = useState<CashSession[]>([]);
  const [movements, setMovements] = useState<CashMovement[]>([]); const [payments, setPayments] = useState<Payment[]>([]);
  const [studies, setStudies] = useState<StudySummary[]>([]); const [cart, setCart] = useState<string[]>([]);
  const [search, setSearch] = useState(''); const [modality, setModality] = useState(''); const [patientId, setPatientId] = useState('');
  const [showAlta, setShowAlta] = useState(false); const [notice, setNotice] = useAutoDismissNotice();
  const shellRef = useRef<HTMLElement>(null);
  const [showQuotePatient, setShowQuotePatient] = useState(false); const [cashAccess, setCashAccess] = useState<CashAccess>();
  const [scheduleOrder, setScheduleOrder] = useState(true);
  const [appointmentMode, setAppointmentMode] = useState<'next_today' | 'scheduled'>('next_today');
  const [appointmentAt, setAppointmentAt] = useState(''); const [slotMinutes, setSlotMinutes] = useState(15);
  const [appointmentStation, setAppointmentStation] = useState(''); const [appointmentAeTitle, setAppointmentAeTitle] = useState('');
  const [managedOrder, setManagedOrder] = useState<Order>();
  const [orderPatientId, setOrderPatientId] = useState('');
  const [orderPatientSearch, setOrderPatientSearch] = useState(''); const [orderPatientMatches, setOrderPatientMatches] = useState<Patient[]>();
  const [altaDuplicates, setAltaDuplicates] = useState<{ payload: Record<string, unknown>; candidates: Patient[] }>();
  const altaFormRef = useRef<HTMLFormElement>(null);
  const [referringPhysicianText, setReferringPhysicianText] = useState('');
  const [referringPhysicianId, setReferringPhysicianId] = useState(''); const [orderReferringPhysicianId, setOrderReferringPhysicianId] = useState('');
  const [managedCatalogItem, setManagedCatalogItem] = useState<CatalogItem>();
  const [catalogComponents, setCatalogComponents] = useState<Record<string, OfferingComponent[]>>({});
  const [pendingScheduledQuote, setPendingScheduledQuote] = useState<{ id: string; patientId: string }>();
  const [error, setError] = useState<string>(); const [busy, setBusy] = useState(false); const [needsReauth, setNeedsReauth] = useState(false);
  const [shareLink, setShareLink] = useState<string>(); const [createdShare, setCreatedShare] = useState<{ studyId: string; shareId: string }>();
  const operational = useOperationalWorklist();
  const [unassignedCount, setUnassignedCount] = useState(0);
  // Aviso en la pestaña cuando llegan estudios capturados a mano; se revisa cada minuto.
  useEffect(() => {
    let alive = true;
    const check = () => unassignedStudiesApi.list(1).then((page) => { if (alive) setUnassignedCount(page.total); }).catch(() => undefined);
    void check();
    const timer = window.setInterval(check, 60_000);
    return () => { alive = false; window.clearInterval(timer); };
  }, []);
  const [messages, setMessages] = useState({ shown: false, waiting: 0 });
  // La pestaña sale cuando el bot toma recados o queda alguno sin contestar.
  const checkMessages = useCallback(() => viewerMessagesApi.summary().then((value) => setMessages({ shown: value.enabled || value.waiting > 0, waiting: value.waiting })).catch(() => undefined), []);
  useEffect(() => {
    void checkMessages();
    const timer = window.setInterval(() => { void checkMessages(); }, 60_000);
    return () => window.clearInterval(timer);
  }, [checkMessages]);
  const desktop = useDesktopPlatform();
  async function prepareDrawer(reason: CashDrawerEvent, cashSessionId: string) {
    setError(undefined); setNotice(undefined);
    const problem = await openCashDrawerFor(desktop.bridge, desktop.status, reason, cashSessionId);
    if (problem) setError(problem); else setNotice('Cajón abierto. Cuenta el efectivo y captura el total.');
  }
  async function openDrawerManually(cashSessionId: string) {
    setError(undefined);
    const problem = await openCashDrawerFor(desktop.bridge, desktop.status, 'supervisor_override', cashSessionId);
    if (problem) setError(problem); else setNotice('Cajón abierto.');
  }

  const load = useCallback(async () => {
    try {
      const values = await Promise.all([operationsApi.patients(), operationsApi.orders(), operationsApi.catalog(), operationsApi.rates(), operationsApi.quotes(), getStudies({ page: 1, pageSize: 100 })]);
      // The patient list is capped at 100; fetch the ones that quotes and orders point to so Caja shows real names.
      const known = new Set(values[0].map((item) => item.id));
      const missingIds = [...new Set([...values[4].map((quote) => quote.patient_id), ...values[1].map((order) => order.patient_id)])].filter((id): id is string => !!id && !known.has(id));
      const extra = missingIds.length ? await operationsApi.patientsByIds(missingIds).catch(() => undefined) : [];
      // If only the names failed, keep the ones already on screen instead of blanking them.
      setPatients((current) => [...values[0], ...(extra ?? current.filter((item) => missingIds.includes(item.id)))]); setOrders(values[1]); setCatalog(values[2]); setRates(values[3]); setQuotes(values[4]); setStudies(values[5].items); setError(undefined);
    } catch (e) { setError(msg(e)); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  // Only feeds the modality chips; if it fails, the cards still show the study's own modality.
  const loadCatalogComponents = useCallback(() => operationsApi.catalogComponents().then(setCatalogComponents).catch(() => undefined), []);
  useEffect(() => { void loadCatalogComponents(); }, [loadCatalogComponents]);
  const loadCash = useCallback(async () => { const values = await Promise.all([operationsApi.cashSessions(), operationsApi.cashMovements(), operationsApi.payments()]); setCash(values[0]); setMovements(values[1]); setPayments(values[2]); }, []);
  useEffect(() => { if (tab !== 'cash') return; operationsApi.cashAccess().then((access) => { setCashAccess(access); if (access.unlocked) void loadCash(); }).catch((e) => setError(msg(e))); }, [tab, loadCash]);
  async function mutate(work: () => Promise<unknown>, success: string): Promise<void> { await tryMutate(work, success); }
  async function tryMutate(work: () => Promise<unknown>, success: string): Promise<boolean> { setBusy(true); setError(undefined); try { await work(); setNotice(success); await Promise.all([load(), operational.refresh(), cashAccess?.unlocked ? loadCash() : Promise.resolve()]); return true; } catch (e) { setError(msg(e)); return false; } finally { setBusy(false); } }
  /** Sets the agreed prices (if any) and then collects. Returns as soon as it is paid, so the ticket does not wait for the lists to refresh. */
  async function chargeQuote({ quote, prices, payment }: ChargeRequest): Promise<ChargeResult | undefined> {
    if (!open) return undefined;
    setBusy(true); setError(undefined); setNotice(undefined);
    try {
      const priced = prices ? await operationsApi.setQuoteLinePrices(quote.id, prices) : quote;
      const paid = payment ? await operationsApi.pay(open.id, quote.id, payment.amount, payment.currency, payment.method) : undefined;
      setPayments((current) => paid && !current.some((item) => item.id === paid.id) ? [paid, ...current] : current);
      return { quote: priced, payment: paid };
    } catch (e) { setError(msg(e)); return undefined; } finally {
      // Also after a failure: the new prices may have been saved even if the payment was not.
      void Promise.all([load(), operational.refresh(), loadCash()]).catch((e) => setError(msg(e))).finally(() => setBusy(false));
    }
  }

  // The order form searches the whole patient registry (the preloaded list only holds the first 100).
  useEffect(() => {
    const text = orderPatientSearch.trim();
    if (text.length < 2) { setOrderPatientMatches(undefined); return; }
    let active = true;
    const timer = window.setTimeout(() => { operationsApi.patients(text).then((found) => { if (active) setOrderPatientMatches(found); }).catch(() => { if (active) setOrderPatientMatches([]); }); }, 300);
    return () => { active = false; window.clearTimeout(timer); };
  }, [orderPatientSearch]);
  const chosenOrderPatient = patients.find((item) => item.id === orderPatientId) ?? orderPatientMatches?.find((item) => item.id === orderPatientId);
  const orderPatientOptions = orderPatientMatches
    ? [...(chosenOrderPatient && !orderPatientMatches.some((item) => item.id === chosenOrderPatient.id) ? [chosenOrderPatient] : []), ...orderPatientMatches]
    : patients;
  const activeRate = rates.find((rate) => rate.is_active); const open = cash.find((item) => item.status === 'open');
  const cartItems = catalog.filter((item) => cart.includes(item.id));
  const cartTotal = catalogTotalMxn(cartItems, activeRate ? Number(activeRate.mxn_per_usd) : undefined);
  const visibleCatalog = catalog.filter((item) => item.is_active && foldText(search).split(/\s+/).filter(Boolean).every((word) => foldText(`${item.name} ${item.code ?? ''}`).includes(word)) && (!modality || item.modality === modality));
  const modalities = [...new Set(catalog.map((item) => item.modality).filter(Boolean))] as string[];

  /** Patient just registered (or picked among possible duplicates) goes straight into the order form. */
  function pickForOrder(patient: Patient, message: string) {
    setPatients((current) => current.some((item) => item.id === patient.id) ? current : [...current, patient]);
    setOrderPatientId(patient.id); setAltaDuplicates(undefined); setNotice(message);
  }
  async function registerPatient(payload: Record<string, unknown>, allowDuplicate: boolean, form?: HTMLFormElement) {
    setBusy(true); setError(undefined);
    try {
      const patient = await operationsApi.createPatient({ ...payload, allow_potential_duplicate: allowDuplicate });
      form?.reset(); altaFormRef.current?.reset();
      pickForOrder(patient, 'Paciente registrado. Ya está elegido en la orden.');
    } catch (e) {
      const candidates = potentialDuplicateCandidates(e);
      if (candidates) setAltaDuplicates({ payload, candidates }); else setError(msg(e));
    } finally { setBusy(false); }
  }
  function submitPatient(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = event.currentTarget; const data = Object.fromEntries(new FormData(form));
    const text = (value: FormDataEntryValue | undefined) => String(value ?? '').trim().replace(/\s+/g, ' ');
    const payload = { first_name: text(data.first_name), last_name: text(data.last_name), second_last_name: text(data.second_last_name) || null, birth_date: parseBirthDate(data.birth_date), sex: data.sex, phone: composePhone(data.phone_country, data.phone) };
    if (!payload.first_name || !payload.last_name) { setError('Completa nombre y apellido paterno.'); return; }
    const birthError = birthDateProblem(data.birth_date); if (birthError) { setError(birthError); return; }
    const phoneError = phoneProblem(data.phone_country, data.phone); if (phoneError) { setError(phoneError); return; }
    void registerPatient(payload, false, form);
  }
  function submitOrder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = event.currentTarget; const data = new FormData(form);
    const patientIdValue = String(data.get('patient_id') ?? ''); const catalogItemId = String(data.get('catalog_item_id') ?? '');
    const scheduled = data.get('send_to_worklist') === 'on'; const scheduledAt = String(data.get('scheduled_at') ?? '');
    const aeTitle = String(data.get('scheduled_station_ae_title') ?? '').trim();
    if (!patientIdValue || !catalogItemId) { setError('Selecciona paciente y estudio.'); return; }
    if (scheduled && !scheduledAt) { setError('Elige fecha y hora para la Worklist.'); return; }
    void tryMutate(async () => {
      const quote = await operationsApi.createQuote([catalogItemId], patientIdValue);
      if (scheduled) {
        await operationsApi.scheduleQuote(quote.id, { mode: 'scheduled', scheduled_at: scheduledAt ? new Date(scheduledAt).toISOString() : null, slot_minutes: 15, station_ae_title: aeTitle || null, referring_physician_id: orderReferringPhysicianId || null });
      }
      return quote;
    }, scheduled ? 'Orden creada en Worklist. Ya se puede cobrar en Caja.' : 'Cotización creada. Ya se puede cobrar en Caja.').then((ok) => { if (ok) { form.reset(); setOrderReferringPhysicianId(''); setOrderPatientId(''); setOrderPatientSearch(''); } });
  }
  function submitCatalog(event: FormEvent<HTMLFormElement>) { event.preventDefault(); const form = event.currentTarget; void mutate(() => operationsApi.createCatalog(Object.fromEntries(new FormData(form))), 'Estudio agregado al catálogo.').then(() => form.reset()); }
  function submitRate(event: FormEvent<HTMLFormElement>) { event.preventDefault(); const form = event.currentTarget; void mutate(() => operationsApi.createRate(String(new FormData(form).get('rate'))), 'Tipo de cambio actualizado.').then(() => form.reset()); }
  async function issueQuote(patient: Patient) {
    if (!cart.length) return;
    if (appointmentMode === 'scheduled' && !appointmentAt) { setError('Selecciona la fecha y hora de la cita.'); return; }
    setBusy(true); setError(undefined);
    try {
      const quote = pendingScheduledQuote?.patientId === patient.id
        ? { id: pendingScheduledQuote.id }
        : await operationsApi.createQuote(cart, patient.id);
      setPendingScheduledQuote({ id: quote.id, patientId: patient.id });
      const createdOrders = await operationsApi.scheduleQuote(quote.id, {
        mode: appointmentMode, scheduled_at: appointmentMode === 'scheduled' ? new Date(appointmentAt).toISOString() : null,
        slot_minutes: slotMinutes, station_name: appointmentStation || null, station_ae_title: appointmentAeTitle || null,
        referring_physician_id: referringPhysicianId || null,
      });
      const first = createdOrders[0]?.scheduled_at ? new Date(createdOrders[0].scheduled_at).toLocaleString('es-MX') : 'sin hora';
      setNotice(`Cotización creada. ${createdOrders.length === 1 ? 'Estudio agendado' : `${createdOrders.length} estudios agendados`} a partir de ${first}.`);
      setPatientId(patient.id); setPatients((current) => current.some((item) => item.id === patient.id) ? current : [...current, patient]);
      setCart([]); setReferringPhysicianId(''); setReferringPhysicianText(''); setPendingScheduledQuote(undefined); setShowQuotePatient(false); await Promise.all([load(), operational.refresh()]);
      scrollReceptionToTop(shellRef.current);
    } catch (e) { setError(msg(e)); throw e; } finally { setBusy(false); }
  }
  function createShare(event: FormEvent<HTMLFormElement>) { event.preventDefault(); const studyId = String(new FormData(event.currentTarget).get('study')); setBusy(true); operationsApi.createShare(studyId).then((share) => { setShareLink(share.public_url ?? `${location.origin}${share.redeem_url}`); setCreatedShare({ studyId, shareId: share.id }); }).catch((e) => setError(msg(e))).finally(() => setBusy(false)); }
  function revokeShare() { if (!createdShare) return; void mutate(() => operationsApi.revokeShare(createdShare.studyId, createdShare.shareId), 'Enlace revocado.').then(() => { setShareLink(undefined); setCreatedShare(undefined); }); }

  return <div className="screen-page">
    <h1 className="screen-title">Recepción</h1>
    <section className="module-shell reception-shell" ref={shellRef}>
      <div className="module-toolbar"><nav className="segmented-tabs">{(['catalog', 'worklist', 'orders', 'studies', 'physicians', 'unassigned', 'messages', 'cash'] as Tab[]).filter((key) => key !== 'messages' || messages.shown || tab === 'messages').map((key) => <button className={tab === key ? 'active' : ''} onClick={() => setTab(key)} key={key}>{tabLabels[key]}{key === 'unassigned' && unassignedCount > 0 && <span className="tab-badge" aria-label={`${unassignedCount} por unir`}>{unassignedCount}</span>}{key === 'messages' && messages.waiting > 0 && <span className="tab-badge" aria-label={`${messages.waiting} sin contestar`}>{messages.waiting}</span>}</button>)}</nav><span className="toolbar-spacer" />
        {tab === 'catalog' && <button className="secondary-action" onClick={() => setShowAlta(!showAlta)}>Dar de alta estudio</button>}
        {tab === 'cash' && cashAccess?.unlocked && open && <span className="cash-pill"><i /> Caja abierta</span>}
        <button className="icon-action" aria-label="Configuración" onClick={() => setTab('settings')}><Settings size={17} aria-hidden="true" /></button>
      </div>
      {(error || notice) && <div className={error ? 'inline-notice error' : 'inline-notice success'}>{error ?? notice}</div>}

      {tab === 'catalog' && <div className="catalog-layout"><section className="catalog-pane">
        {showAlta && <form className="drawer-form" onSubmit={submitCatalog}><input name="code" required placeholder="Código" /><input name="name" required placeholder="Nombre del estudio" /><select name="modality" defaultValue="DX"><option>DX</option><option>US</option><option>CT</option><option>MR</option><option>MG</option><option>PX</option><option>CR</option><option>PT</option><option>NM</option></select><input name="amount" required type="number" min="0" step=".01" placeholder="Precio" /><select name="currency"><option>MXN</option><option>USD</option></select><button disabled={busy}>Guardar estudio</button></form>}
        <div className="catalog-filters"><label className="search-box"><Search size={16} aria-hidden="true" /><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Nombre de estudio" /></label><select aria-label="Filtrar por modalidad" value={modality} onChange={(event) => setModality(event.target.value)}><option value="">Todas las modalidades</option>{modalities.map((item) => <option key={item}>{item}</option>)}</select></div>
        <div className="catalog-cards">{visibleCatalog.map((item) => {
          const selected = cart.includes(item.id);
          const components = catalogComponents[item.id];
          const isComposite = !!components?.length;
          return <article className={selected ? 'catalog-card selected' : 'catalog-card'} key={item.id}>
            <div><strong>{item.name.toUpperCase()}</strong><button className="square-add" onClick={() => setCart(selected ? cart.filter((id) => id !== item.id) : [...cart, item.id])}>{selected ? '×' : '+'}</button></div>
            <div className="catalog-price">
              <span className="modality-chip-stack">{isComposite
                ? components.map((component) => <span className="modality-chip" key={component.id}>{component.procedure_definition.modality}</span>)
                : <span className="modality-chip">{item.modality ?? item.code}</span>}
              </span>
              <b>{money(item.amount, item.currency)}</b>
            </div>
            <small>Indicaciones para estudio:</small><p>{item.description ?? 'No requiere preparación previa'}</p>
            <button className="offering-components-action" onClick={() => setManagedCatalogItem(item)}>{isComposite ? `Paquete de ${components.length}` : 'Procedimientos'}</button>
          </article>;
        })}</div>
      </section><aside className="quote-pane"><header><span>Cotizador</span><small>{cart.length === 1 ? '1 estudio' : `${cart.length} estudios`}</small></header>{!cart.length ? <div className="empty-cart"><p>Agrega estudios con <b>+</b><br />para armar la cotización</p></div> : <><div className="quote-items">{cartItems.map((item) => { const mxn = item.currency === 'MXN' ? Number(item.amount) : Number(item.amount) * Number(activeRate?.mxn_per_usd ?? 0); const usd = item.currency === 'USD' ? Number(item.amount) : activeRate ? Number(item.amount) / Number(activeRate.mxn_per_usd) : undefined; return <article key={item.id}><strong>{item.name}</strong><button onClick={() => setCart(cart.filter((id) => id !== item.id))}>×</button><span className="modality-chip">{item.modality ?? item.code}</span><b>{money(mxn, 'MXN')}</b><small>{usd !== undefined ? money(usd, 'USD') : 'Falta el tipo de cambio'}</small></article>; })}</div><footer><div className="appointment-box"><span className="panel-kicker">Cita</span><div className="appointment-modes"><button className={appointmentMode === 'next_today' ? 'active' : ''} onClick={() => setAppointmentMode('next_today')}>Hoy</button><button className={appointmentMode === 'scheduled' ? 'active' : ''} onClick={() => setAppointmentMode('scheduled')}>Elegir fecha y hora</button></div>{appointmentMode === 'scheduled' && <label>Inicio de la cita<input type="datetime-local" value={appointmentAt} onChange={(e) => setAppointmentAt(e.target.value)} required /></label>}<div className="field-pair">{appointmentMode === 'scheduled' && <label>Tiempo por estudio<select value={slotMinutes} onChange={(e) => setSlotMinutes(Number(e.target.value))}><option value="15">15 min</option><option value="30">30 min</option><option value="45">45 min</option><option value="60">60 min</option></select></label>}<label>Sala / equipo<input value={appointmentStation} onChange={(e) => setAppointmentStation(e.target.value)} placeholder="Opcional" /></label></div><label>AE Title del equipo<input value={appointmentAeTitle} maxLength={16} onChange={(e) => setAppointmentAeTitle(e.target.value.trim())} placeholder="Opcional" /></label><ReferringPhysicianField value={referringPhysicianId} onChange={setReferringPhysicianId} initialText={referringPhysicianText} onUnresolvedChange={setReferringPhysicianText} disabled={busy} />{appointmentMode === 'scheduled' && cart.length > 1 && <small>Los estudios se agendan uno tras otro.</small>}</div>{patientId && <div className="selected-patient">Paciente: {patients.find((p) => p.id === patientId)?.first_name} · Exp. {patients.find((p) => p.id === patientId)?.mrn}</div>}<div className="quote-total"><span>Total</span><b>{money(cartTotal, 'MXN')}</b><small>{activeRate ? money(cartTotal / Number(activeRate.mxn_per_usd), 'USD') : 'Sin tipo de cambio'}</small></div><button className="primary-action" onClick={() => setShowQuotePatient(true)} disabled={busy || (cartItems.some((i) => i.currency === 'USD') && !activeRate)}>Crear cotización y agendar</button></footer></>}</aside></div>}

      {tab === 'worklist' && <section className="table-screen"><div className="table-tools"><div><h2>Lista de trabajo</h2><p>Estudios de hoy</p></div><button className="secondary-action" onClick={() => void operational.refresh()}>Actualizar</button></div>{operational.error && <div className="inline-notice error">{operational.error}</div>}{!operational.items.length && orders.some((item) => item.status === 'registered') && <div className="inline-notice warning">Hay {orders.filter((item) => item.status === 'registered').length} órdenes sin fecha; por eso no salen en la Worklist.</div>}<OperationalWorklistTable items={operational.items} /></section>}
      {tab === 'orders' && <section className="table-screen"><div className="table-tools"><div><h2>Órdenes</h2><p>Editar, reprogramar o cancelar.</p></div><button className="secondary-action" onClick={() => setShowAlta(!showAlta)}>Alta de paciente y orden</button></div>{showAlta && <div className="dual-forms"><form className="drawer-form" ref={altaFormRef} onSubmit={submitPatient}><input name="first_name" required placeholder="Nombre(s)" /><input name="last_name" required placeholder="Apellido paterno" /><input name="second_last_name" placeholder="Apellido materno" /><BirthDateField /><select name="sex" required defaultValue="" aria-label="Sexo biológico"><option value="" disabled>Sexo biológico</option><option value="female">Femenino</option><option value="male">Masculino</option></select><PhoneField /><ReferringPhysicianField value={orderReferringPhysicianId} onChange={setOrderReferringPhysicianId} disabled={busy} /><small>El expediente se asigna solo.</small>{altaDuplicates ? <div className="duplicate-warning"><strong>Ya hay pacientes parecidos. ¿Es alguno de estos?</strong><div className="patient-results">{altaDuplicates.candidates.map((patient) => <button type="button" key={patient.id} onClick={() => pickForOrder(patient, 'Paciente existente elegido en la orden.')}><span><b>{[patient.first_name, patient.last_name, patient.second_last_name].filter(Boolean).join(' ')}</b><small>Exp. {patient.mrn} · {patient.birth_date}</small></span><span>Usar este</span></button>)}</div><div className="dialog-actions"><button type="button" onClick={() => setAltaDuplicates(undefined)}>Revisar datos</button><button type="button" className="text-danger" disabled={busy} onClick={() => void registerPatient(altaDuplicates.payload, true)}>Es otra persona, registrar</button></div></div> : <button disabled={busy}>Guardar paciente</button>}</form><form className="drawer-form order-form" onSubmit={submitOrder}><input type="search" value={orderPatientSearch} onChange={(event) => setOrderPatientSearch(event.target.value)} placeholder="Buscar paciente: nombre, teléfono o expediente" aria-label="Buscar paciente" /><select name="patient_id" required value={orderPatientId} onChange={(event) => { const picked = orderPatientMatches?.find((item) => item.id === event.target.value); if (picked) setPatients((current) => current.some((item) => item.id === picked.id) ? current : [...current, picked]); setOrderPatientId(event.target.value); }}><option value="" disabled>{orderPatientSearch.trim().length >= 2 ? orderPatientOptions.length === 1 ? '1 paciente' : `${orderPatientOptions.length} pacientes` : 'Paciente'}</option>{orderPatientOptions.map((p) => <option value={p.id} key={p.id}>{patientListName(p)} · {p.birth_date} · {p.mrn}</option>)}</select><div className="readonly-field">Accession <b>Se asignará al confirmar</b></div><select name="catalog_item_id" required defaultValue="" aria-label="Estudio"><option value="" disabled>Estudio</option>{catalog.filter((item) => item.is_active).map((item) => <option value={item.id} key={item.id}>{item.modality ? `${item.modality} · ` : ''}{item.name} · ${Number(item.amount).toLocaleString('es-MX')} {item.currency}</option>)}</select><ReferringPhysicianField value={orderReferringPhysicianId} onChange={setOrderReferringPhysicianId} disabled={busy} /><label className="worklist-toggle"><input name="send_to_worklist" type="checkbox" checked={scheduleOrder} onChange={(event) => setScheduleOrder(event.target.checked)} /> Programar en Worklist</label>{scheduleOrder && <><input name="scheduled_at" required type="datetime-local" aria-label="Fecha y hora programada" /><input name="scheduled_station_ae_title" maxLength={16} placeholder="AE Title del equipo (opcional)" /></>}<button disabled={busy}>Crear orden</button></form></div>}<DataTable orders={orders} patients={patients} onManage={setManagedOrder} /></section>}

      {tab === 'studies' && <ReceptionStudies />}
      {tab === 'physicians' && <ReferringPhysiciansDirectory />}
      {tab === 'messages' && <ViewerMessages onChanged={() => void checkMessages()} />}
      {tab === 'unassigned' && <UnassignedStudiesTray onCountChange={setUnassignedCount} onChanged={() => Promise.all([load(), operational.refresh()]).then(() => undefined)} />}

      {tab === 'cash' && <CashModule needsReauth={needsReauth} access={cashAccess} open={open} quotes={quotes} patients={patients} movements={open ? movements.filter((item) => item.cash_session_id === open.id) : []} payments={open ? payments.filter((item) => item.cash_session_id === open.id) : []} quotePayments={payments} activeRate={activeRate} busy={busy} onUnlock={async () => { setBusy(true); setNeedsReauth(false); try { const access = await operationsApi.unlockCash(); setCashAccess(access); await loadCash(); } catch (e) { if (isFreshAuthenticationError(e)) { setNeedsReauth(true); } else { setError(msg(e)); } } finally { setBusy(false); } }} onLock={async () => { await operationsApi.lockCash(); setCashAccess({ unlocked: false, mode: 'locked' }); setCash([]); setMovements([]); setPayments([]); }} onOpen={(mxn, usd) => mutate(() => operationsApi.openCash(mxn, usd), 'Caja abierta.')} onCharge={chargeQuote} onMovement={(kind, currency, amount) => mutate(() => operationsApi.createCashMovement(open!.id, kind, currency, amount), 'Movimiento registrado.')} onRefund={open ? async (quoteId) => { await mutate(() => operationsApi.refundQuote(open.id, quoteId), 'Devolución registrada en caja.'); if (desktop.status.environment === 'macos') await openDrawerManually(open.id); } : undefined} onOpenDrawer={desktop.status.environment === 'macos' && open ? () => openDrawerManually(open.id) : undefined} onPrepareDrawer={desktop.status.environment === 'macos' ? (reason) => prepareDrawer(reason, reason === 'cash_closing' && open ? open.id : crypto.randomUUID()) : undefined} onClose={(mxn, usd) => mutate(() => operationsApi.closeCash(open!.id, mxn, usd), 'Caja cerrada y corte generado.')} />}

      {tab === 'settings' && <section className="settings-screen"><div className="table-tools"><div><h2>Configuración de recepción</h2><p>Tipo de cambio, enlaces e impresora</p></div></div><div className="settings-grid"><article><div className="panel-kicker">Tipo de cambio</div><div className="rate-display">1 USD = <b>{activeRate?.mxn_per_usd ?? 'Sin capturar'}</b> MXN</div><form className="drawer-form" onSubmit={submitRate}><input name="rate" required type="number" min=".000001" step=".000001" placeholder="Nuevo tipo de cambio" /><button>Guardar</button></form><small>{rates.length} tipos de cambio anteriores</small></article><article><div className="panel-kicker">Portal del paciente</div><form className="drawer-form" onSubmit={createShare}><select name="study" required defaultValue=""><option value="" disabled>Selecciona estudio</option>{studies.map((s) => <option value={s.id} key={s.id}>{s.patientName} · {s.description}</option>)}</select><button>Crear enlace 72 h</button></form>{shareLink && <><output className="share-link">{shareLink}</output><button className="text-danger" onClick={revokeShare}>Revocar enlace</button></>}</article><DeviceStatusPanel /><DeviceSettingsPanel /></div></section>}
    </section>{showQuotePatient && <QuotePatientDialog onClose={() => setShowQuotePatient(false)} onSelect={issueQuote} referringPhysicianId={referringPhysicianId} onReferringPhysicianChange={setReferringPhysicianId} referringPhysicianText={referringPhysicianText} />}{managedOrder && <OrderManagementDialog order={managedOrder} patient={patients.find((item) => item.id === managedOrder.patient_id)} onClose={() => setManagedOrder(undefined)} onSaved={async (message) => { setNotice(message); await Promise.all([load(), operational.refresh()]); }} />}{managedCatalogItem && <OfferingComponentsDialog item={managedCatalogItem} onClose={() => setManagedCatalogItem(undefined)} onSaved={async (message) => { setNotice(message); await loadCatalogComponents(); }} />}
  </div>;
}

function DataTable({ title, subtitle, orders, patients, onManage }: { title?: string; subtitle?: string; orders: Order[]; patients: Patient[]; onManage: (order: Order) => void }) {
  const patient = (id: string) => patients.find((item) => item.id === id);
  return <section className="dense-table"><header>{title && <div><h2>{title}</h2><p>{subtitle}</p></div>}</header><div className="dense-row dense-head order-row"><span>Paciente</span><span>Modalidad</span><span>Estudio / cita</span><span>Accession</span><span>Estado</span><span>Acción</span></div>{orders.map((order) => { const p = patient(order.patient_id); return <div className="dense-row order-row" key={order.id}><span><b>{p ? patientListName(p) : 'Paciente'}</b><small>Exp. {p?.mrn}</small></span><span><i className="modality-chip">{order.modality}</i></span><span>{order.description ?? 'Estudio de imagen'}<small>{order.scheduled_at ? new Date(order.scheduled_at).toLocaleString('es-MX') : 'Sin programar'}</small></span><span className="mono">{order.accession_number}</span><span><i className={`status-pill ${order.status}`}>{orderStatusLabel(order.status)}</i></span><span><button className="row-action" onClick={() => onManage(order)}>Gestionar</button></span></div>; })}{!orders.length && <div className="empty-table">No hay órdenes registradas</div>}</section>;
}
