import { useDesktopPlatform } from './context';
import type { DesktopStatus } from './types';

const availability = (value: boolean) => value ? 'Disponible' : 'No disponible';
const bridgeLabel = { checking: 'Comprobando', connected: 'Conectada', unavailable: 'Sin conexión', error: 'Error' } as const;

export function DeviceStatusPanel({ status: suppliedStatus }: { status?: DesktopStatus }) {
  const platform = useDesktopPlatform();
  const status = suppliedStatus ?? platform.status;
  return <article className="device-status" data-environment={status.environment} data-bridge-state={status.bridgeState}>
    <div className="panel-kicker">Este equipo</div>
    <h3>{status.environment === 'macos' ? 'App de Mac' : 'Navegador'}</h3>
    <dl>
      <div><dt>Conexión con la app</dt><dd>{bridgeLabel[status.bridgeState]}</dd></div>
      <div><dt>Protocolo</dt><dd>{status.protocol ? `${status.protocol} v${status.protocolVersion ?? '?'}` : 'No disponible'}</dd></div>
      <div><dt>Versión de la app</dt><dd>{status.nativeAppVersion ?? 'No disponible'}</dd></div>
      <div><dt>Impresión</dt><dd>{availability(status.capabilities.printing)}</dd></div>
      <div><dt>Estado de la impresora</dt><dd>{availability(status.capabilities.printerStatus)}</dd></div>
      <div><dt>Cajón</dt><dd>{availability(status.capabilities.cashDrawer)}</dd></div>
      <div><dt>Ajustes</dt><dd>{availability(status.capabilities.deviceSettings)}</dd></div>
    </dl>
    {status.bridgeState === 'error' && <small>Error de conexión: {status.errorCode ?? 'INTERNAL_ERROR'}</small>}
  </article>;
}
