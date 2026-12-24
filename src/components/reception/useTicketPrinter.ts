import { ReceiptPrintingService } from '@apollo/react-integration';
import type { ReceiptDocument } from '@apollo/receipt-core';
import { useDesktopPlatform } from '../../platform/desktop';

/**
 * Prints on the ticket printer of the Mac app. `inMacApp` says whether a ticket is expected to come
 * out by itself; in a plain browser there is no ticket printer and the caller offers window.print().
 */
export function useTicketPrinter() {
  const { bridge, status } = useDesktopPlatform();
  async function print(build: (logoReference?: string) => ReceiptDocument): Promise<void> {
    if (!bridge || !status.capabilities.printing) throw new Error('La impresora de tickets no está lista. Revisa que esté encendida y conectada.');
    const profile = await bridge.getDeviceProfile();
    const document = build(profile.ticket?.logoEnabled ? profile.ticket.logo?.assetId : undefined);
    await new ReceiptPrintingService(bridge).printReceipt(document, {
      printerId: profile.selectedPrinterId,
      width: profile.ticket?.width ?? '80mm',
      cutMode: profile.ticket?.cutMode,
    });
  }
  return { inMacApp: status.environment === 'macos', print };
}
