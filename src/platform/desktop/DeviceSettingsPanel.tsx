import { useCallback, useEffect, useMemo, useState } from 'react';
import type { DeviceProfile, DeviceProfileUpdate, PrinterInfo, PrintJobResult } from '@apollo/bridge-contract';
import { money, syntheticReceipt } from '@apollo/receipt-core';
import { CashDrawerService, ReceiptPrintingService } from '@apollo/react-integration';
import { useDesktopPlatform } from './context';
import type { DesktopPlatform } from './types';

type ActionState = 'idle' | 'pending' | 'accepted' | 'completed' | 'failed' | 'unknown';

const actionLabel: Record<ActionState, string> = {
  idle: '', pending: 'Enviando…', accepted: 'Trabajo aceptado; confirma la salida física.',
  completed: 'Completado.', failed: 'Falló.', unknown: 'Resultado físico desconocido; no se reintentará automáticamente.',
};

function syntheticPrintDocument(profile: DeviceProfile) {
  const document = syntheticReceipt('voucher');
  document.reference = 'TEST-0001';
  document.issuedAt = new Date().toISOString();
  document.header = { lines: ['PRUEBA DE IMPRESIÓN', 'Bridge: Connected'] };
  document.facility = {
    name: 'BELSTREL PACS',
    ...(profile.ticket?.logoEnabled && profile.ticket.logo ? { logoReference: profile.ticket.logo.assetId } : {}),
  };
  delete document.customer;
  document.lines = [{ description: 'Texto sintético á é í ó ú ñ Ñ', quantity: '1', unitAmount: money('MXN', '100.00'), total: money('MXN', '100.00') }];
  document.subtotal = money('MXN', '100.00');
  document.adjustments = [];
  document.total = money('MXN', '100.00');
  document.payments = [{ method: 'cash', label: 'Pago', amount: money('MXN', '100.00') }];
  document.change = money('MXN', '0.00');
  document.footer = { lines: ['*** TICKET SINTÉTICO ***', '*** SIN VALIDEZ CLÍNICA ***'] };
  delete document.qrReference;
  return document;
}

export function DeviceSettingsPanel({ platform: suppliedPlatform }: { platform?: DesktopPlatform }) {
  const contextPlatform = useDesktopPlatform();
  const platform = suppliedPlatform ?? (contextPlatform.bridge ? contextPlatform : undefined);
  const [profile, setProfile] = useState<DeviceProfile>();
  const [printers, setPrinters] = useState<PrinterInfo[]>([]);
  const [error, setError] = useState<string>();
  const [printState, setPrintState] = useState<ActionState>('idle');
  const [drawerState, setDrawerState] = useState<ActionState>('idle');
  const [confirmDrawer, setConfirmDrawer] = useState(false);

  const load = useCallback(async () => {
    if (!platform?.bridge || !platform.status.capabilities.deviceSettings) return;
    try {
      const [nextProfile, nextPrinters] = await Promise.all([
        platform.bridge.getDeviceProfile(),
        platform.status.environment === 'macos' ? platform.bridge.listPrinters() : Promise.resolve([]),
      ]);
      setProfile(nextProfile);
      setPrinters(nextPrinters);
      setError(undefined);
    } catch (value) {
      setError(value instanceof Error ? value.message : 'No fue posible leer el perfil local.');
    }
  }, [platform]);

  useEffect(() => { void load(); }, [load]);
  const printing = useMemo(() => profile && platform?.bridge ? new ReceiptPrintingService(platform.bridge) : undefined, [platform, profile]);
  const drawer = useMemo(() => platform?.bridge ? new CashDrawerService(platform.bridge) : undefined, [platform]);

  async function updateProfile(update: DeviceProfileUpdate) {
    if (!platform?.bridge) return;
    try { setProfile(await platform.bridge.updateDeviceProfile(update)); setError(undefined); }
    catch (value) { setError(value instanceof Error ? value.message : 'No fue posible actualizar el perfil.'); }
  }

  async function selectLogo() {
    if (!platform?.bridge) return;
    try { await platform.bridge.selectTicketLogo(); await load(); setError(undefined); }
    catch (value) { setError(value instanceof Error ? value.message : 'No fue posible seleccionar el PNG.'); }
  }

  async function removeLogo() {
    if (!platform?.bridge) return;
    try { await platform.bridge.removeTicketLogo(); await load(); setError(undefined); }
    catch (value) { setError(value instanceof Error ? value.message : 'No fue posible eliminar el logo.'); }
  }

  async function printSyntheticTicket() {
    if (!printing || !profile?.ticket) return;
    setPrintState('pending'); setError(undefined);
    try {
      const result: PrintJobResult = await printing.printReceipt(syntheticPrintDocument(profile), {
        printerId: profile.selectedPrinterId,
        width: profile.ticket.width,
        cutMode: profile.ticket.cutMode,
      });
      setPrintState(result.status);
    } catch (value) {
      setPrintState('failed');
      setError(value instanceof Error ? value.message : 'Falló la impresión sintética.');
    }
  }

  async function openDiagnosticDrawer() {
    if (!drawer) return;
    setDrawerState('pending'); setError(undefined); setConfirmDrawer(false);
    try {
      const result = await drawer.openDiagnostic();
      setDrawerState(result.status === 'pulse_sent' ? 'unknown' : result.status === 'opened' ? 'completed' : 'failed');
    } catch (value) {
      setDrawerState('failed');
      setError(value instanceof Error ? value.message : 'Falló la prueba diagnóstica del cajón.');
    }
  }

  if (!platform || !platform.status.capabilities.deviceSettings) {
    return <article className="device-settings" data-available="false">
      <div className="panel-kicker">DISPOSITIVO / TICKET</div>
      <h3>Configuración nativa no disponible</h3>
      <p>El navegador conserva su fallback de impresión y no controla cutter ni cajón.</p>
    </article>;
  }

  return <article className="device-settings" data-available="true">
    <div className="panel-kicker">DISPOSITIVO</div>
    <h3>Impresora y ticket</h3>
    {error && <div className="inline-notice error">{error}</div>}
    {!profile ? <p>Cargando perfil local…</p> : <>
      <label>Impresora
        <select aria-label="Impresora" value={profile.selectedPrinterId ?? ''} onChange={(event) => void updateProfile({ printerId: event.target.value })}>
          {!printers.length && <option value={profile.selectedPrinterId ?? ''}>Sin impresora Belstrel disponible</option>}
          {printers.map((printer) => <option value={printer.id} key={printer.id}>{printer.name} · {printer.connectionType ?? 'unknown'}</option>)}
        </select>
      </label>
      <div className="device-setting-row">
        <label>Ancho
          <select aria-label="Ancho de ticket" value={profile.ticket?.width ?? '80mm'} onChange={(event) => void updateProfile({ width: event.target.value as '58mm' | '80mm' })}>
            <option value="58mm">58 mm</option><option value="80mm">80 mm</option>
          </select>
        </label>
        <label>Corte
          <select aria-label="Modo de corte" value={profile.ticket?.cutMode ?? 'none'} onChange={(event) => void updateProfile({ cutMode: event.target.value as 'none' | 'full' | 'partial' })}>
            <option value="none">Sin corte</option><option value="full">Completo</option><option value="partial">Parcial</option>
          </select>
        </label>
      </div>

      <section className="ticket-logo-settings">
        <div><div className="panel-kicker">TICKET / LOGO</div><h4>Logo PNG local</h4></div>
        {profile.ticket?.logo ? <>
          <img className="ticket-logo-preview" src={profile.ticket.logo.previewURL} alt="Preview del logo del ticket" />
          <dl>
            <div><dt>Nombre</dt><dd>{profile.ticket.logo.logicalName}</dd></div>
            <div><dt>Dimensiones</dt><dd>{profile.ticket.logo.width} × {profile.ticket.logo.height} px</dd></div>
            <div><dt>Tamaño</dt><dd>{Math.ceil(profile.ticket.logo.fileSize / 1024)} KiB</dd></div>
            <div><dt>Estado</dt><dd>Listo</dd></div>
          </dl>
          <label>Alineación
            <select aria-label="Alineación del logo" value={profile.ticket.logoAlignment} onChange={(event) => void updateProfile({ logoAlignment: event.target.value as 'left' | 'center' | 'right' })}>
              <option value="left">Izquierda</option><option value="center">Centro</option><option value="right">Derecha</option>
            </select>
          </label>
          <label className="device-check"><input type="checkbox" checked={profile.ticket.logoEnabled} onChange={(event) => void updateProfile({ logoEnabled: event.target.checked })} /> Incluir logo al imprimir</label>
          <div className="device-actions"><button onClick={() => void selectLogo()}>Reemplazar</button><button className="text-danger" onClick={() => void removeLogo()}>Eliminar</button></div>
        </> : <button onClick={() => void selectLogo()}>Seleccionar PNG</button>}
      </section>

      <div className="device-actions">
        <button disabled={!platform.status.capabilities.printing || printState === 'pending'} onClick={() => void printSyntheticTicket()}>Imprimir prueba</button>
      </div>
      {printState !== 'idle' && <output className={`device-result ${printState}`}>{actionLabel[printState]}</output>}

      {profile.diagnosticDrawerEnabled && <section className="drawer-diagnostic">
        <div className="panel-kicker">DIAGNÓSTICO LOCAL · DEBUG</div>
        {!confirmDrawer
          ? <button onClick={() => setConfirmDrawer(true)}>Abrir cajón de prueba</button>
          : <div className="device-actions"><button onClick={() => void openDiagnosticDrawer()}>Confirmar TEST OPEN DRAWER</button><button onClick={() => setConfirmDrawer(false)}>Cancelar</button></div>}
        {drawerState !== 'idle' && <output className={`device-result ${drawerState}`}>{actionLabel[drawerState]}</output>}
      </section>}
    </>}
  </article>;
}
