import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { inviteWhatsappUrl, institutionsApi, type Institution, type InstitutionInvite, type InstitutionUser } from '../../api/institutions';
import type { Payer, ReferringPhysician } from '../../api/operations';

const PORTAL_PATH = '/instituciones';

function fold(value: string): string {
  return value.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

/** Configuración → Instituciones: which "Médico que refiere" entries make a study belong to an
 * institution, and the institution's main account (one per institution). */
export function InstitutionsSettings() {
  const [institutions, setInstitutions] = useState<Institution[]>();
  const [referrers, setReferrers] = useState<ReferringPhysician[]>([]);
  const [payers, setPayers] = useState<Payer[]>([]);
  const [editing, setEditing] = useState<Institution | 'new'>();
  const [accounts, setAccounts] = useState<Institution>();
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const load = () => institutionsApi.list().then(setInstitutions).catch((caught: Error) => setError(caught.message));
  useEffect(() => {
    void load();
    institutionsApi.referringPhysicians().then(setReferrers).catch(() => undefined);
    institutionsApi.payers().then(setPayers).catch(() => undefined);
  }, []);
  const names = useMemo(() => new Map(referrers.map((item) => [item.id, item.full_name])), [referrers]);

  return <div className="settings-tab-content">
    <div className="module-toolbar"><h2>Instituciones</h2><button className="primary-action" onClick={() => setEditing('new')}>+ Nueva institución</button></div>
    <p className="form-note">Cada institución (ISSSTESON, ISSSTE, IMSS, Marina…) tiene una cuenta principal que ve en <b>{location.origin}{PORTAL_PATH}</b> todos sus estudios y se los manda a sus médicos. Un estudio es de la institución cuando en Recepción se eligió uno de sus "médicos que refieren" (o su dependencia en Cobertura).</p>
    {notice && <div className="inline-notice success">{notice}</div>}
    {error && <div className="inline-notice error">{error}</div>}
    {institutions === undefined && !error && <p className="dialog-state">Cargando…</p>}
    {institutions?.length === 0 && <p className="dialog-state">Todavía no hay instituciones. Empieza con ISSSTESON.</p>}
    <div className="component-list">
      {institutions?.map((item) => <div className="component-row" key={item.id}>
        <span className="modality-chip">{item.is_active ? 'Activa' : 'Inactiva'}</span>
        <span><b>{item.name}</b><small>{item.referring_physician_ids.map((id) => names.get(id) ?? '…').join(', ') || 'Sin médicos que refieren'}{item.payer_id ? ` · Cobertura ${payers.find((p) => p.id === item.payer_id)?.name ?? ''}` : ''}</small></span>
        <span className="component-row-actions">
          <button className="row-action" onClick={() => setEditing(item)}>Editar</button>
          <button className="row-action" onClick={() => setAccounts(item)}>Cuenta principal</button>
        </span>
      </div>)}
    </div>
    {editing && <InstitutionDialog institution={editing === 'new' ? undefined : editing} referrers={referrers} payers={payers}
      onClose={() => setEditing(undefined)} onSaved={async (message) => { setNotice(message); await load(); }} />}
    {accounts && <AccountsDialog institution={accounts} onClose={() => setAccounts(undefined)} />}
  </div>;
}

function InstitutionDialog({ institution, referrers, payers, onClose, onSaved }: {
  institution?: Institution; referrers: ReferringPhysician[]; payers: Payer[]; onClose: () => void; onSaved: (message: string) => Promise<void>;
}) {
  const [picked, setPicked] = useState<Set<string>>(new Set(institution?.referring_physician_ids ?? []));
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const visible = useMemo(() => {
    const needle = fold(search.trim());
    return referrers
      .filter((item) => picked.has(item.id) || (item.is_active && (!needle || fold(item.full_name).includes(needle))))
      .sort((a, b) => Number(picked.has(b.id)) - Number(picked.has(a.id)) || Number(b.kind === 'institution') - Number(a.kind === 'institution') || a.full_name.localeCompare(b.full_name));
  }, [referrers, picked, search]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const value = {
      name: String(data.get('name') ?? '').trim(), payer_id: String(data.get('payer_id') ?? '') || null,
      referring_physician_ids: [...picked], notes: String(data.get('notes') ?? '').trim() || null,
      is_active: institution ? data.get('is_active') === 'on' : true,
    };
    if (!value.name) { setError('Escribe el nombre.'); return; }
    if (!value.referring_physician_ids.length && !value.payer_id) { setError('Elige al menos un médico que refiere o una dependencia; si no, la institución no verá ningún estudio.'); return; }
    setBusy(true); setError('');
    try {
      if (institution) await institutionsApi.update(institution.id, value); else await institutionsApi.create(value);
      await onSaved(institution ? 'Institución actualizada.' : 'Institución creada. Ahora crea su cuenta principal.');
      onClose();
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'No se pudo guardar.'); } finally { setBusy(false); }
  }

  return <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <section className="apollo-dialog" role="dialog" aria-modal="true" aria-labelledby="institution-dialog-title">
      <header><div><span className="panel-kicker">INSTITUCIÓN</span><h2 id="institution-dialog-title">{institution?.name ?? 'Nueva institución'}</h2>
        <p>Los estudios de las órdenes con estos "médicos que refieren" serán visibles para la institución.</p></div>
        <button className="icon-action" aria-label="Cerrar" onClick={onClose}>×</button></header>
      {error && <div className="inline-notice error">{error}</div>}
      <form className="patient-form" onSubmit={submit}>
        <label>Nombre<input name="name" required defaultValue={institution?.name} placeholder="Ej. ISSSTESON Puerto Peñasco" /></label>
        <label>Médicos que refieren de esta institución
          <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar en el directorio" />
        </label>
        <div className="institution-referrers">
          {visible.slice(0, 60).map((item) => <label className="checkbox-row" key={item.id}>
            <input type="checkbox" checked={picked.has(item.id)} onChange={() => setPicked((current) => { const next = new Set(current); if (next.has(item.id)) next.delete(item.id); else next.add(item.id); return next; })} />
            {item.full_name}{item.kind === 'institution' ? ' (institución)' : ''}
          </label>)}
        </div>
        <label>También por cobertura (opcional)<select name="payer_id" defaultValue={institution?.payer_id ?? ''}>
          <option value="">Ninguna</option>{payers.filter((p) => p.is_active || p.id === institution?.payer_id).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select></label>
        <label>Notas (opcional)<textarea name="notes" defaultValue={institution?.notes ?? ''} /></label>
        {institution && <label className="checkbox-row"><input type="checkbox" name="is_active" defaultChecked={institution.is_active} /> Activa (si la desactivas, nadie de la institución puede entrar)</label>}
        <button className="primary-action" disabled={busy}>{busy ? 'Guardando…' : institution ? 'Guardar cambios' : 'Crear institución'}</button>
      </form>
    </section>
  </div>;
}

function AccountsDialog({ institution, onClose }: { institution: Institution; onClose: () => void }) {
  const [users, setUsers] = useState<InstitutionUser[]>();
  const [invite, setInvite] = useState<InstitutionInvite>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const load = () => institutionsApi.users(institution.id).then(setUsers).catch((caught: Error) => setError(caught.message));
  useEffect(() => { void load(); }, [institution.id]);
  const coordinator = users?.find((user) => user.role === 'coordinator' && user.is_active);
  const physicians = users?.filter((user) => user.role === 'physician') ?? [];

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>;
    setBusy(true); setError('');
    try {
      setInvite(await institutionsApi.createCoordinator(institution.id, {
        full_name: data.full_name, email: data.email, phone: data.phone || undefined,
        professional_license: data.professional_license || undefined, specialty: data.specialty || undefined,
      }));
      await load();
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'No se pudo crear la cuenta.'); } finally { setBusy(false); }
  }
  const act = async (action: () => Promise<unknown>) => { setError(''); try { await action(); await load(); } catch (caught) { setError(caught instanceof Error ? caught.message : 'No se pudo.'); } };

  return <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <section className="apollo-dialog" role="dialog" aria-modal="true" aria-labelledby="institution-accounts-title">
      <header><div><span className="panel-kicker">CUENTA PRINCIPAL</span><h2 id="institution-accounts-title">{institution.name}</h2>
        <p>Una persona por institución. Ella invita a sus médicos desde el portal.</p></div>
        <button className="icon-action" aria-label="Cerrar" onClick={onClose}>×</button></header>
      {error && <div className="inline-notice error">{error}</div>}
      {invite && <div className="inline-notice success">
        {invite.email_sent ? `Se mandó el enlace a ${invite.email}.` : 'No se mandó correo: copia el enlace o mándalo por WhatsApp.'} Sirve una vez y vence en 7 días.
        <div className="institution-invite-link"><code>{invite.invite_url}</code></div>
        <span className="component-row-actions">
          <button className="row-action" onClick={() => void navigator.clipboard?.writeText(invite.invite_url)}>Copiar enlace</button>
          {inviteWhatsappUrl(invite, 'Radiodiagnóstico') && <a className="row-action" href={inviteWhatsappUrl(invite, 'Radiodiagnóstico')} target="_blank" rel="noopener">Mandar por WhatsApp</a>}
        </span>
      </div>}
      {users === undefined && <p className="dialog-state">Cargando…</p>}
      {coordinator && <div className="component-list"><div className="component-row">
        <span className="modality-chip">{coordinator.has_password ? 'Activa' : 'Pendiente'}</span>
        <span><b>{coordinator.full_name}</b><small>{coordinator.email}{coordinator.phone ? ` · ${coordinator.phone}` : ''}{coordinator.last_login_at ? ` · último acceso ${new Date(coordinator.last_login_at).toLocaleString('es-MX')}` : ''}</small></span>
        <span className="component-row-actions">
          <button className="row-action" onClick={() => void act(async () => setInvite(await institutionsApi.reinvite(coordinator.id)))}>{coordinator.has_password ? 'Nueva contraseña' : 'Reenviar enlace'}</button>
          <button className="row-action" onClick={() => { if (window.confirm(`¿Quitarle el acceso a ${coordinator.full_name}?`)) void act(() => institutionsApi.deactivate(coordinator.id)); }}>Quitar acceso</button>
        </span>
      </div></div>}
      {users && !coordinator && <form className="patient-form" onSubmit={submit}>
        <div className="field-pair"><label>Nombre completo<input name="full_name" required maxLength={160} /></label><label>Correo<input name="email" type="email" required maxLength={254} /></label></div>
        <div className="field-pair"><label>Celular (WhatsApp)<input name="phone" inputMode="tel" maxLength={20} /></label><label>Cargo o especialidad<input name="specialty" maxLength={120} /></label></div>
        <label>Cédula profesional (opcional)<input name="professional_license" maxLength={32} /></label>
        <button className="primary-action" disabled={busy}>{busy ? 'Creando…' : 'Crear cuenta principal'}</button>
      </form>}
      {physicians.length > 0 && <>
        <p className="form-note">Médicos que invitó la institución:</p>
        <div className="component-list">{physicians.map((user) => <div className="component-row" key={user.id}>
          <span className="modality-chip">{user.is_active ? (user.has_password ? 'Activa' : 'Pendiente') : 'Sin acceso'}</span>
          <span><b>{user.full_name}</b><small>{[user.specialty, user.email].filter(Boolean).join(' · ')}</small></span>
          {user.is_active && <span className="component-row-actions"><button className="row-action" onClick={() => { if (window.confirm(`¿Quitarle el acceso a ${user.full_name}?`)) void act(() => institutionsApi.deactivate(user.id)); }}>Quitar acceso</button></span>}
        </div>)}</div>
      </>}
    </section>
  </div>;
}
