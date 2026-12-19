import { useEffect, useState } from 'react';
import type { DeviceProfile } from '@apollo/bridge-contract';
import { ReceiptPrintingService } from '@apollo/react-integration';
import type { TicketSettings } from '../../api/operations';
import { useDesktopPlatform } from '../../platform/desktop';
import ticketLogoURL from '../../assets/radiodiagnostico-ticket.png';
import { ticketPreviewReceipt } from './ticketPreviewReceipt';

type PrintState = 'idle' | 'pending' | 'done' | 'failed';

export function TicketPreview({ value }: { value: TicketSettings }) {
  const platform = useDesktopPlatform();
  const canPrintOnDevice = Boolean(platform.bridge && platform.status.capabilities.printing && platform.status.capabilities.deviceSettings);
  const [profile, setProfile] = useState<DeviceProfile>();
  const [state, setState] = useState<PrintState>('idle');
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (!canPrintOnDevice || !platform.bridge) return;
    let active = true;
    platform.bridge.getDeviceProfile().then((next) => { if (active) setProfile(next); }).catch(() => undefined);
    return () => { active = false; };
  }, [canPrintOnDevice, platform.bridge]);

  const logoURL = profile?.ticket?.logo?.previewURL ?? ticketLogoURL;

  async function print() {
    if (!canPrintOnDevice || !platform.bridge) { window.print(); return; }
    setState('pending'); setMessage('');
    try {
      const current = profile ?? await platform.bridge.getDeviceProfile();
      const logoReference = current.ticket?.logoEnabled ? current.ticket.logo?.assetId : undefined;
      await new ReceiptPrintingService(platform.bridge).printReceipt(ticketPreviewReceipt(value, { logoReference }), {
        printerId: current.selectedPrinterId,
        width: current.ticket?.width ?? '80mm',
        cutMode: current.ticket?.cutMode,
      });
      setState('done'); setMessage('Enviado a la impresora de tickets.');
    } catch (error) {
      setState('failed'); setMessage(error instanceof Error ? error.message : 'No fue posible imprimir.');
    }
  }

  return <aside className={`ticket-preview paper-${value.paper_width}`}>
    <small>VISTA PREVIA · SIN VALIDEZ FISCAL</small>
    {value.show_logo && <img className="ticket-logo" src={logoURL} alt="Logo del ticket" />}
    <h3>{value.commercial_name}</h3>
    {value.legal_name && <p>{value.legal_name}</p>}{value.tax_id && <p>RFC {value.tax_id}</p>}
    {value.address && <p>{value.address}</p>}{value.phone && <p>Tel. {value.phone}</p>}
    {value.header_text && <p>{value.header_text}</p>}<hr />
    {value.show_folio && <p>Folio Q-000042</p>}{value.show_patient && <p>Paciente: Persona de Prueba</p>}
    {value.show_studies && <p>US ABDOMEN {value.show_line_prices && '··· $1,200.00'}</p>}
    {value.show_subtotal && <p>Subtotal: $1,200.00</p>}{value.show_total && <h4>Total: $1,200.00 {value.show_currency && 'MXN'}</h4>}
    {value.show_exchange_rate && <p>1 USD = 18.50 MXN</p>}{value.show_payment_method && <p>Pago: efectivo</p>}
    {value.footer_text && <footer>{value.footer_text}</footer>}{value.final_message && <footer><b>{value.final_message}</b></footer>}
    <button type="button" disabled={state === 'pending'} onClick={() => void print()}>{canPrintOnDevice ? 'Imprimir en impresora de tickets' : 'Imprimir vista previa'}</button>
    {message && <output className={`ticket-print-result ${state}`}>{message}</output>}
  </aside>;
}
