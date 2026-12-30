import { createPortal } from 'react-dom';
import { useCallback, useEffect, useMemo, useState, type CSSProperties, type FormEvent } from 'react';
import { ArrowRight, Building2, CheckCircle2, Clock3, Copy, Download, FileText, Images, LogOut, MessageCircle, Search, Send, ShieldCheck, UserPlus, Users, X } from 'lucide-react';
import {
  institutionPortal, inviteWhatsappUrl, PortalError,
  type AssignmentResult, type DownloadFormat, type InstitutionInvite, type InstitutionMe, type InstitutionStudy, type InstitutionVisitPage,
  type InstitutionUser, type StudyFilters,
} from '../api/institutions';
import { BelkaLogo } from '../components/brand';
import { FALLBACK_BRAND, loadBrand, type ClinicBrand } from '../portal/branding';
import '../portal/portal.css';
import '../portal/institution.css';

const PASSWORD_MIN = 10;
const LOCALE = 'es-MX';

function formatDate(value?: string | null): string | undefined {
  if (!value) return undefined;
  const date = new Date(/^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T12:00:00` : value);
  return Number.isNaN(date.getTime()) ? undefined : new Intl.DateTimeFormat(LOCALE, { day: 'numeric', month: 'short', year: 'numeric' }).format(date);
}

function ageFrom(birth?: string | null): string | undefined {
  if (!birth) return undefined;
  const born = new Date(`${birth}T12:00:00`);
  if (Number.isNaN(born.getTime())) return undefined;
  const now = new Date();
  let years = now.getFullYear() - born.getFullYear();
  if (now.getMonth() < born.getMonth() || (now.getMonth() === born.getMonth() && now.getDate() < born.getDate())) years -= 1;
  return `${years} años`;
}

function message(error: unknown): string {
  return error instanceof PortalError || error instanceof Error ? error.message : 'Algo salió mal.';
}

function useBrand(): ClinicBrand {
  const [brand, setBrand] = useState<ClinicBrand>(FALLBACK_BRAND);
  useEffect(() => { loadBrand().then(setBrand); }, []);
  useEffect(() => { document.title = `Empresas e instituciones · ${brand.clinic_name}`; }, [brand]);
  return brand;
}

type View = { kind: 'loading' } | { kind: 'login' } | { kind: 'activate'; token: string } | { kind: 'home'; me: InstitutionMe };

export function InstitutionPortalPage() {
  const brand = useBrand();
  const [logoFailed, setLogoFailed] = useState(false);
  const [view, setView] = useState<View>({ kind: 'loading' });

  useEffect(() => {
    document.documentElement.classList.add('portal-html');
    return () => document.documentElement.classList.remove('portal-html');
  }, []);

  useEffect(() => {
    const token = new URLSearchParams(location.search).get('token');
    if (token) {
      window.history.replaceState(null, document.title, '/instituciones');
      setView({ kind: 'activate', token });
      return;
    }
    institutionPortal.me().then((me) => setView({ kind: 'home', me })).catch(() => setView({ kind: 'login' }));
  }, []);

  const signOut = () => { void institutionPortal.logout().finally(() => setView({ kind: 'login' })); };
  const themeVars = { '--brand-primary': brand.primary, '--brand-accent': brand.accent } as CSSProperties;
  const wide = view.kind === 'home';

  return (
    <div className="portal-root" style={themeVars} lang="es">
      <div className={`portal-frame${wide ? ' inst-frame--wide' : ''}`}>
        <header className="portal-header portal-rise" style={{ '--i': 0 } as CSSProperties}>
          {brand.logo_url && !logoFailed
            ? <img className="portal-logo" src={brand.logo_url} alt={brand.clinic_name} onError={() => setLogoFailed(true)} />
            : <span className="portal-logo-text"><BelkaLogo size={26} /> {brand.clinic_name}</span>}
          {view.kind === 'home'
            ? <button className="inst-signout" onClick={signOut}><LogOut size={15} /> Salir</button>
            : <span className="portal-tag"><ShieldCheck size={14} /> <span>Empresas e instituciones</span></span>}
        </header>
        <main className="portal-main">
          {view.kind === 'loading' && <article className="portal-card"><div className="sk sk--eyebrow" /><div className="sk sk--title" /><div className="sk sk--cta" /></article>}
          {view.kind === 'login' && <LoginCard onDone={(me) => setView({ kind: 'home', me })} />}
          {view.kind === 'activate' && <ActivateCard token={view.token} onDone={(me) => setView({ kind: 'home', me })} onInvalid={() => setView({ kind: 'login' })} />}
          {view.kind === 'home' && <Home me={view.me} onExpired={() => setView({ kind: 'login' })} />}
        </main>
        <footer className="portal-footer">
          <nav aria-label="Información legal"><a href="/privacidad.html">Aviso de privacidad</a>{brand.phone && <span>Tel. {brand.phone}</span>}</nav>
          <p className="portal-powered">Tecnología <BelkaLogo size={11} /> belstrel pacs</p>
        </footer>
      </div>
    </div>
  );
}

function LoginCard({ onDone }: { onDone: (me: InstitutionMe) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setBusy(true); setError('');
    institutionPortal.login(String(data.get('email') ?? ''), String(data.get('password') ?? ''))
      .then(onDone).catch((caught) => { setError(message(caught)); setBusy(false); });
  };
  return (
    <article className="portal-card portal-rise inst-narrow" style={{ '--i': 1 } as CSSProperties}>
      <div className="portal-gate-icon"><Building2 size={24} /></div>
      <h1 className="portal-gate-title">Estudios de tu empresa o institución</h1>
      <p className="portal-gate-text">Entra con el correo y la contraseña de tu cuenta.</p>
      <form className="portal-form" onSubmit={submit}>
        <label className="portal-field"><span>Correo</span><input name="email" type="email" autoComplete="username" required /></label>
        <label className="portal-field"><span>Contraseña</span><input name="password" type="password" autoComplete="current-password" required /></label>
        {error && <p className="portal-form-error" role="alert">{error}</p>}
        <button className="portal-cta" disabled={busy}><span>{busy ? 'Entrando…' : 'Entrar'}</span><ArrowRight size={20} /></button>
      </form>
      <p className="portal-hint">¿Olvidaste tu contraseña o no tienes cuenta? Pide un enlace nuevo a quien te dio acceso o a Radiodiagnóstico.</p>
    </article>
  );
}

function ActivateCard({ token, onDone, onInvalid }: { token: string; onDone: (me: InstitutionMe) => void; onInvalid: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [failed, setFailed] = useState(false);
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const password = String(data.get('password') ?? '');
    if (password.length < PASSWORD_MIN) { setError(`Usa al menos ${PASSWORD_MIN} caracteres.`); return; }
    if (password !== String(data.get('confirm') ?? '')) { setError('Las contraseñas no coinciden.'); return; }
    setBusy(true); setError('');
    institutionPortal.acceptInvite(token, password).then(onDone).catch((caught) => {
      setBusy(false);
      if (caught instanceof PortalError && caught.status === 401) setFailed(true);
      else setError(message(caught));
    });
  };
  if (failed) {
    return (
      <article className="portal-card portal-error portal-rise" style={{ '--i': 1 } as CSSProperties}>
        <div className="portal-error-icon"><Clock3 size={26} /></div>
        <h1>Este enlace ya no es válido</h1>
        <p>Los enlaces sirven una sola vez y vencen a los 7 días. Pide uno nuevo a quien te dio acceso.</p>
        <button className="portal-cta" onClick={onInvalid}><span>Ir a iniciar sesión</span><ArrowRight size={20} /></button>
      </article>
    );
  }
  return (
    <article className="portal-card portal-rise inst-narrow" style={{ '--i': 1 } as CSSProperties}>
      <div className="portal-gate-icon"><ShieldCheck size={24} /></div>
      <h1 className="portal-gate-title">Elige tu contraseña</h1>
      <p className="portal-gate-text">Con ella entrarás a ver los estudios. Usa al menos {PASSWORD_MIN} caracteres. Puede ser una frase corta.</p>
      <form className="portal-form" onSubmit={submit}>
        <label className="portal-field"><span>Contraseña nueva</span><input name="password" type="password" autoComplete="new-password" minLength={PASSWORD_MIN} required /></label>
        <label className="portal-field"><span>Repítela</span><input name="confirm" type="password" autoComplete="new-password" minLength={PASSWORD_MIN} required /></label>
        {error && <p className="portal-form-error" role="alert">{error}</p>}
        <button className="portal-cta" disabled={busy}><span>{busy ? 'Guardando…' : 'Guardar y entrar'}</span><ArrowRight size={20} /></button>
      </form>
    </article>
  );
}

function Home({ me, onExpired }: { me: InstitutionMe; onExpired: () => void }) {
  const coordinator = me.user.role === 'coordinator';
  const [tab, setTab] = useState<'studies' | 'physicians'>('studies');
  const [physicians, setPhysicians] = useState<InstitutionUser[]>([]);
  const guard = useCallback((error: unknown) => { if (error instanceof PortalError && error.status === 401) onExpired(); }, [onExpired]);
  const loadPhysicians = useCallback(() => {
    if (coordinator) institutionPortal.physicians().then(setPhysicians).catch(guard);
  }, [coordinator, guard]);
  useEffect(() => { loadPhysicians(); }, [loadPhysicians]);

  return (
    <>
      <section className="portal-card portal-rise inst-hero" style={{ '--i': 1 } as CSSProperties}>
        <p className="portal-eyebrow">{me.institution_name}</p>
        <h1 className="inst-hello">Hola, {me.user.full_name}</h1>
        <p className="portal-gate-text">
          {coordinator
            ? 'Aquí están los pacientes que mandaste, con sus imágenes y reportes. Cada .zip lleva el nombre del paciente.'
            : 'Aquí ves los estudios que te enviaron.'}
        </p>
        {coordinator && (
          <div className="portal-segment inst-tabs" role="tablist">
            <button role="tab" aria-selected={tab === 'studies'} className={tab === 'studies' ? 'is-active' : ''} onClick={() => setTab('studies')}><Images size={15} /> Estudios</button>
            <button role="tab" aria-selected={tab === 'physicians'} className={tab === 'physicians' ? 'is-active' : ''} onClick={() => setTab('physicians')}><Users size={15} /> Médicos ({physicians.filter((p) => p.is_active).length})</button>
          </div>
        )}
      </section>
      {tab === 'studies' && <Studies coordinator={coordinator} physicians={physicians} guard={guard} />}
      {tab === 'physicians' && coordinator && <Physicians me={me} physicians={physicians} reload={loadPhysicians} guard={guard} />}
    </>
  );
}

/** Why a download came back to the list instead of starting (`?aviso=` set by the server). */
const DOWNLOAD_NOTICES: Record<string, string> = {
  busy: 'Hay otras descargas en curso. Inténtalo de nuevo en un momento.',
  many: 'Son demasiados pacientes para una sola descarga. Elige menos días.',
  error: 'No se pudo descargar. Inténtalo de nuevo en un momento.',
};

/** The clinic's calendar day, whatever the clock of this computer says. */
function clinicDay(daysAgo = 0): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Hermosillo' }).format(new Date(Date.now() - daysAgo * 86_400_000));
}

const PERIODS: { label: string; range: () => Pick<StudyFilters, 'date_from' | 'date_to'> }[] = [
  { label: 'Todos', range: () => ({ date_from: undefined, date_to: undefined }) },
  { label: 'Hoy', range: () => ({ date_from: clinicDay(), date_to: clinicDay() }) },
  { label: 'Ayer', range: () => ({ date_from: clinicDay(1), date_to: clinicDay(1) }) },
  { label: 'Últimos 7 días', range: () => ({ date_from: clinicDay(6), date_to: clinicDay() }) },
];

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

function Studies({ coordinator, physicians, guard }: { coordinator: boolean; physicians: InstitutionUser[]; guard: (error: unknown) => void }) {
  const [filters, setFilters] = useState<StudyFilters>({ report: 'all', page: 1 });
  const [search, setSearch] = useState('');
  const [page, setPage] = useState<InstitutionVisitPage>();
  const [error, setError] = useState('');
  const [format, setFormat] = useState<DownloadFormat>('jpg');
  const [notice, setNotice] = useState(() => DOWNLOAD_NOTICES[new URLSearchParams(location.search).get('aviso') ?? ''] ?? '');
  const [sending, setSending] = useState<InstitutionStudy>();
  const [opening, setOpening] = useState<string>();

  useEffect(() => { if (notice) window.history.replaceState(null, document.title, '/instituciones'); }, [notice]);

  const load = useCallback(() => {
    setError('');
    institutionPortal.visits(filters).then(setPage).catch((caught) => { guard(caught); setError(message(caught)); });
  }, [filters, guard]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    const id = window.setTimeout(() => setFilters((current) => (current.q ?? '') === search.trim() ? current : { ...current, q: search.trim() || undefined, page: 1 }), 350);
    return () => window.clearTimeout(id);
  }, [search]);

  const openViewer = (study: InstitutionStudy) => {
    // Open the tab now (still inside the click) so the browser does not block it as a pop-up.
    const tab = window.open('', '_blank');
    setOpening(study.id);
    institutionPortal.viewer(study.id)
      .then(({ viewer_url }) => { if (tab) tab.location.href = viewer_url; else window.location.href = viewer_url; })
      .catch((caught) => { tab?.close(); guard(caught); setError(message(caught)); })
      .finally(() => setOpening(undefined));
  };
  const started = () => setNotice('Descargando. El archivo queda en la carpeta de descargas de tu equipo.');

  const pages = page ? Math.max(1, Math.ceil(page.total / page.page_size)) : 1;
  const tooMany = page ? page.total > page.download_limit : false;
  return (
    <section className="portal-card portal-rise" style={{ '--i': 2 } as CSSProperties} aria-label="Estudios">
      <div className="inst-periods" role="group" aria-label="Fecha">
        {PERIODS.map(({ label, range }) => {
          const value = range();
          const active = filters.date_from === value.date_from && filters.date_to === value.date_to;
          return <button key={label} className={`inst-period${active ? ' is-active' : ''}`} aria-pressed={active} onClick={() => setFilters({ ...filters, ...value, page: 1 })}>{label}</button>;
        })}
      </div>
      <div className="inst-filters">
        <label className="inst-search"><Search size={16} /><input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Paciente, expediente o estudio" aria-label="Buscar" /></label>
        <select aria-label="Reporte" value={filters.report} onChange={(event) => setFilters({ ...filters, report: event.target.value as StudyFilters['report'], page: 1 })}>
          <option value="all">Con y sin reporte</option><option value="signed">Con reporte firmado</option><option value="pending">Reporte pendiente</option>
        </select>
        <label className="inst-date"><span>Desde</span><input type="date" value={filters.date_from ?? ''} onChange={(event) => setFilters({ ...filters, date_from: event.target.value || undefined, page: 1 })} /></label>
        <label className="inst-date"><span>Hasta</span><input type="date" value={filters.date_to ?? ''} onChange={(event) => setFilters({ ...filters, date_to: event.target.value || undefined, page: 1 })} /></label>
      </div>
      {page && page.items.length > 0 && page.downloads_enabled && (
        <div className="inst-download">
          <strong>{plural(page.total, 'paciente', 'pacientes')}</strong>
          <label className="inst-format"><span>Imágenes en</span>
            <select value={format} onChange={(event) => setFormat(event.target.value as DownloadFormat)}>
              <option value="jpg">JPG</option><option value="dicom">DICOM</option>
            </select>
          </label>
          {tooMany
            ? <span className="inst-sub">Para descargar todos juntos elige menos días (hasta {page.download_limit} pacientes).</span>
            : <a className="inst-btn" href={institutionPortal.allDownloadUrl(filters, format)} onClick={started}><Download size={16} /> Descargar todos (.zip)</a>}
        </div>
      )}
      {notice && <p className="inst-notice" role="status">{notice}</p>}
      {error && <p className="portal-form-error" role="alert">{error}</p>}
      {!page && !error && <div className="sk sk--cta" />}
      {page && page.items.length === 0 && (
        <p className="portal-empty">{coordinator ? 'No hay estudios con estos filtros.' : 'Todavía no te han enviado estudios. Cuando te manden uno, aparecerá aquí.'}</p>
      )}
      {page && page.items.length > 0 && (
        <ul className="inst-list">
          {page.items.map((visit) => (
            <li key={visit.id} className="inst-visit">
              <header className="inst-visit-head">
                <div>
                  <strong className="inst-patient">{visit.patient_name}</strong>
                  <span className="inst-sub">{[formatDate(visit.study_date), visit.patient_mrn && `Exp. ${visit.patient_mrn}`, ageFrom(visit.patient_birth_date)].filter(Boolean).join(' · ')}</span>
                </div>
                {page.downloads_enabled && visit.images_available && (
                  <a className="inst-btn inst-btn--primary" href={institutionPortal.visitDownloadUrl(visit.id, format)} onClick={started} aria-label={`Descargar .zip de ${visit.patient_name}`}><Download size={16} /> Descargar .zip</a>
                )}
              </header>
              <ul className="inst-visit-studies">
                {visit.studies.map((study) => (
                  <li key={study.id}>
                    <div className="inst-study-main">
                      <span className="inst-study-name">{study.description ?? 'Estudio de imagen'}</span>
                      {study.report_signed
                        ? <span className="inst-state inst-state--ok"><CheckCircle2 size={14} /> Reporte firmado</span>
                        : <span className="inst-state inst-state--wait"><Clock3 size={14} /> Reporte pendiente</span>}
                      {study.note && <p className="inst-note">{study.note}</p>}
                      {coordinator && study.sent_to.length > 0 && <span className="inst-sent"><Send size={13} /> Enviado a {study.sent_to.map((row) => row.full_name).join(', ')}</span>}
                    </div>
                    <div className="inst-actions">
                      <button className="inst-btn" disabled={!study.images_available || opening === study.id} onClick={() => openViewer(study)} title={study.images_available ? undefined : 'Las imágenes todavía no llegan'}>
                        <Images size={16} /> {opening === study.id ? 'Abriendo…' : 'Ver imágenes'}
                      </button>
                      {study.report_signed && <a className="inst-btn" href={institutionPortal.reportUrl(study.id)} target="_blank" rel="noopener"><FileText size={16} /> Reporte</a>}
                      {coordinator && physicians.some((p) => p.is_active) && <button className="inst-btn" onClick={() => setSending(study)}><Send size={16} /> Enviar a médico</button>}
                    </div>
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      )}
      {page && pages > 1 && (
        <nav className="inst-pager" aria-label="Páginas">
          <button className="inst-btn" disabled={page.page <= 1} onClick={() => setFilters({ ...filters, page: page.page - 1 })}>Anterior</button>
          <span>Página {page.page} de {pages}</span>
          <button className="inst-btn" disabled={page.page >= pages} onClick={() => setFilters({ ...filters, page: page.page + 1 })}>Siguiente</button>
        </nav>
      )}
      {sending && <SendDialog study={sending} physicians={physicians.filter((p) => p.is_active)} onClose={() => setSending(undefined)} onSent={load} guard={guard} />}
    </section>
  );
}

function SendDialog({ study, physicians, onClose, onSent, guard }: {
  study: InstitutionStudy; physicians: InstitutionUser[]; onClose: () => void; onSent: () => void; guard: (error: unknown) => void;
}) {
  const already = useMemo(() => new Set(study.sent_to.map((row) => row.user_id)), [study]);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [results, setResults] = useState<AssignmentResult[]>();

  const toggle = (id: string) => setPicked((current) => { const next = new Set(current); if (next.has(id)) next.delete(id); else next.add(id); return next; });
  const submit = () => {
    setBusy(true); setError('');
    institutionPortal.send(study.id, [...picked], note.trim() || undefined)
      .then((rows) => { setResults(rows); onSent(); })
      .catch((caught) => { guard(caught); setError(message(caught)); })
      .finally(() => setBusy(false));
  };
  const unsend = (userId: string) => {
    institutionPortal.unsend(study.id, userId).then(() => { onSent(); onClose(); }).catch((caught) => { guard(caught); setError(message(caught)); });
  };

  // Rendered at the portal root: inside the animated card, position:fixed would be relative to the card.
  return createPortal(
    <div className="inst-overlay" role="dialog" aria-modal="true" aria-labelledby="inst-send-title" onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div className="portal-card inst-dialog">
        <header className="portal-card-head"><h2 id="inst-send-title"><Send size={18} /> Enviar estudio</h2><button className="inst-icon" onClick={onClose} aria-label="Cerrar"><X size={18} /></button></header>
        <p className="inst-sub">{study.patient_name} · {study.description ?? 'Estudio'}{formatDate(study.study_date) ? ` · ${formatDate(study.study_date)}` : ''}</p>
        {results ? (
          <>
            <p className="portal-gate-text">Listo. El médico ya lo ve al entrar a su cuenta.</p>
            <ul className="inst-results">
              {results.map((row) => (
                <li key={row.user_id}>
                  <span><strong>{row.full_name}</strong><small>{row.email_sent ? 'Se le avisó por correo.' : 'No se mandó correo. Avísale por WhatsApp.'}</small></span>
                  {row.whatsapp_url && <a className="inst-btn inst-btn--wa" href={row.whatsapp_url} target="_blank" rel="noopener"><MessageCircle size={16} /> Avisar por WhatsApp</a>}
                </li>
              ))}
            </ul>
            <button className="portal-cta" onClick={onClose}><span>Hecho</span></button>
          </>
        ) : physicians.length === 0 ? (
          <p className="portal-empty">Aún no das de alta médicos. Ve a la pestaña Médicos para invitar al primero.</p>
        ) : (
          <>
            <div className="inst-pick">
              {physicians.map((physician) => (
                <label key={physician.id} className="portal-check">
                  <input type="checkbox" checked={picked.has(physician.id)} onChange={() => toggle(physician.id)} />
                  <span><strong>{physician.full_name}</strong>{physician.specialty ? ` · ${physician.specialty}` : ''}
                    {already.has(physician.id) && <small className="inst-already"> Ya lo tiene · <button type="button" className="inst-link" onClick={() => unsend(physician.id)}>quitárselo</button></small>}
                  </span>
                </label>
              ))}
            </div>
            <label className="portal-field"><span>Nota para el médico (opcional)</span><textarea className="inst-textarea" value={note} maxLength={500} onChange={(event) => setNote(event.target.value)} placeholder="Ej.: valorar fractura de radio distal" /></label>
            {error && <p className="portal-form-error" role="alert">{error}</p>}
            <button className="portal-cta" disabled={busy || picked.size === 0} onClick={submit}><span>{busy ? 'Enviando…' : picked.size > 1 ? `Enviar a ${picked.size} médicos` : 'Enviar'}</span><Send size={18} /></button>
          </>
        )}
      </div>
    </div>,
    document.querySelector('.portal-root') ?? document.body,
  );
}

function InviteResult({ invite, from, onClose }: { invite: InstitutionInvite; from: string; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  const wa = inviteWhatsappUrl(invite, from);
  return (
    <div className="inst-invite">
      <p><strong>{invite.full_name}</strong> {invite.email_sent ? 'recibió el enlace por correo.' : 'todavía no recibe nada: mándale este enlace.'} Sirve una vez y vence en 7 días.</p>
      <div className="inst-invite-link"><code>{invite.invite_url}</code></div>
      <div className="inst-actions">
        <button className="inst-btn" onClick={() => { void navigator.clipboard?.writeText(invite.invite_url).then(() => setCopied(true)); }}><Copy size={16} /> {copied ? 'Copiado' : 'Copiar enlace'}</button>
        {wa && <a className="inst-btn inst-btn--wa" href={wa} target="_blank" rel="noopener"><MessageCircle size={16} /> Mandar por WhatsApp</a>}
        <button className="inst-btn" onClick={onClose}>Cerrar</button>
      </div>
    </div>
  );
}

function Physicians({ me, physicians, reload, guard }: { me: InstitutionMe; physicians: InstitutionUser[]; reload: () => void; guard: (error: unknown) => void }) {
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [invite, setInvite] = useState<InstitutionInvite>();

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>;
    setBusy(true); setError('');
    institutionPortal.invitePhysician({
      full_name: data.full_name, email: data.email, phone: data.phone || undefined,
      professional_license: data.professional_license || undefined, specialty: data.specialty || undefined,
    }).then((created) => { setInvite(created); setAdding(false); reload(); })
      .catch((caught) => { guard(caught); setError(message(caught)); })
      .finally(() => setBusy(false));
  };
  const reinvite = (user: InstitutionUser) => institutionPortal.reinvitePhysician(user.id).then(setInvite).catch((caught) => { guard(caught); setError(message(caught)); });
  const deactivate = (user: InstitutionUser) => {
    if (!window.confirm(`¿Quitarle el acceso a ${user.full_name}? Ya no verá ningún estudio.`)) return;
    institutionPortal.deactivatePhysician(user.id).then(reload).catch((caught) => { guard(caught); setError(message(caught)); });
  };

  return (
    <section className="portal-card portal-rise" style={{ '--i': 2 } as CSSProperties} aria-label="Médicos">
      <header className="portal-card-head">
        <h2><Users size={18} /> Médicos de {me.institution_name}</h2>
        {!adding && <button className="inst-btn inst-btn--primary" onClick={() => { setAdding(true); setInvite(undefined); }}><UserPlus size={16} /> Invitar médico</button>}
      </header>
      {invite && <InviteResult invite={invite} from={me.user.full_name} onClose={() => setInvite(undefined)} />}
      {adding && (
        <form className="portal-form inst-grid" onSubmit={submit}>
          <label className="portal-field"><span>Nombre completo</span><input name="full_name" required maxLength={160} placeholder="Dr. Nombre Apellido" /></label>
          <label className="portal-field"><span>Correo</span><input name="email" type="email" required maxLength={254} /></label>
          <label className="portal-field"><span>Celular (para avisarle por WhatsApp)</span><input name="phone" inputMode="tel" maxLength={20} /></label>
          <label className="portal-field"><span>Especialidad</span><input name="specialty" maxLength={120} /></label>
          <label className="portal-field"><span>Cédula profesional</span><input name="professional_license" maxLength={32} /></label>
          {error && <p className="portal-form-error" role="alert">{error}</p>}
          <div className="inst-actions">
            <button className="inst-btn inst-btn--primary" disabled={busy}><UserPlus size={16} /> {busy ? 'Invitando…' : 'Crear cuenta e invitar'}</button>
            <button type="button" className="inst-btn" onClick={() => setAdding(false)}>Cancelar</button>
          </div>
        </form>
      )}
      {!adding && error && <p className="portal-form-error" role="alert">{error}</p>}
      {physicians.length === 0 && !adding && <p className="portal-empty">Invita a los médicos de tu equipo. Cada uno tendrá su propia cuenta y verá solo los estudios que le envíes.</p>}
      {physicians.length > 0 && (
        <ul className="portal-list">
          {physicians.map((user) => (
            <li key={user.id} className={user.is_active ? '' : 'inst-inactive'}>
              <div>
                <strong>{user.full_name}</strong>
                <span>{[user.specialty, user.email, user.professional_license && `Céd. ${user.professional_license}`].filter(Boolean).join(' · ')}</span>
                <span>{!user.is_active ? 'Sin acceso' : user.has_password ? (user.last_login_at ? `Último acceso ${formatDate(user.last_login_at)}` : 'Cuenta activa') : 'Invitación pendiente'}</span>
              </div>
              {user.is_active && (
                <div className="inst-actions">
                  <button className="inst-btn" onClick={() => void reinvite(user)}>{user.has_password ? 'Nuevo enlace' : 'Reenviar invitación'}</button>
                  <button className="inst-btn inst-btn--danger" onClick={() => deactivate(user)}>Quitar acceso</button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
