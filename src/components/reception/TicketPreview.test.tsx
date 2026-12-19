import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { assertReceiptDocument } from '@apollo/receipt-core';
import type { ApolloDesktopBridge } from '@apollo/bridge-client';
import type { DeviceProfile } from '@apollo/bridge-contract';
import type { TicketSettings } from '../../api/operations';
import { DesktopPlatformProvider } from '../../platform/desktop';
import type { DesktopPlatform } from '../../platform/desktop/types';
import { TicketPreview } from './TicketPreview';
import { ticketPreviewReceipt } from './ticketPreviewReceipt';

const settings = {
  id: 't1', commercial_name: 'Radio diagnostico', legal_name: 'Razón Social SA', tax_id: 'XAXX010101000', address: 'Calle 1', phone: '638 000 0000',
  header_text: 'Gracias por su visita', footer_text: 'Pie', final_message: 'Vuelva pronto',
  show_logo: true, show_folio: true, show_patient: true, show_studies: true, show_line_prices: true, show_subtotal: true, show_total: true,
  show_currency: true, show_exchange_rate: true, show_payment_method: true, paper_width: '80mm',
} as unknown as TicketSettings;

const logo = { assetId: 'ticket-logo' as const, logicalName: 'radiodiagnostico.png', width: 552, height: 158, fileSize: 16197, sha256: 'b'.repeat(64), updatedAt: '2026-12-18T00:00:00.000Z', status: 'ready' as const, previewURL: 'apollo-reception-asset://ticket-logo?rev=b' };

function platformWith(printJob = vi.fn(async (request: { printJobId: string }) => ({ printJobId: request.printJobId, status: 'accepted' as const, acceptedAt: '2026-12-18T00:00:00.000Z' }))) {
  const profile: DeviceProfile = {
    deviceId: 'imac', displayName: 'iMac', platform: 'macos', settingsWritable: true, selectedPrinterId: 'Apollo_EC_PM_80320', diagnosticDrawerEnabled: false,
    ticket: { width: '80mm', cutMode: 'partial', logoEnabled: true, logoAlignment: 'center', logo },
  };
  const bridge = {
    getCapabilities: vi.fn(async () => ({ bridgeVersion: 1 as const, platform: 'macos' as const, capabilities: { printing: true, cashDrawer: false, printerStatus: false, deviceSettings: true } })),
    getDeviceProfile: vi.fn(async () => profile),
    printJob,
  } as unknown as ApolloDesktopBridge;
  const platform: DesktopPlatform = { bridge, status: { environment: 'macos', bridgeState: 'connected', capabilities: { printing: true, cashDrawer: false, printerStatus: false, deviceSettings: true } } } as DesktopPlatform;
  return { platform, printJob };
}

describe('ticketPreviewReceipt', () => {
  it('builds a valid receipt with the configured data and the device logo', () => {
    const document = ticketPreviewReceipt(settings, { logoReference: 'ticket-logo', now: new Date('2026-12-18T20:00:00Z') });
    expect(() => assertReceiptDocument(document)).not.toThrow();
    expect(document.facility).toMatchObject({ name: 'Radio diagnostico', legalName: 'Razón Social SA', taxId: 'XAXX010101000', logoReference: 'ticket-logo' });
    expect(document.header?.lines).toContain('Paciente: Persona de Prueba');
    expect(document.footer?.lines).toEqual(['1 USD = 18.50 MXN', 'Pie', 'Vuelva pronto']);
  });

  it('leaves the logo out when the ticket hides it', () => {
    const document = ticketPreviewReceipt({ ...settings, show_logo: false }, { logoReference: 'ticket-logo' });
    expect(document.facility.logoReference).toBeUndefined();
  });
});

describe('TicketPreview', () => {
  it('shows the real logo, not the word APOLLO', () => {
    render(<TicketPreview value={settings} />);
    expect(screen.getByRole('img', { name: 'Logo del ticket' })).toBeTruthy();
    expect(screen.queryByText('APOLLO')).toBeNull();
  });

  it('prints on the EC Line through the desktop app', async () => {
    const { platform, printJob } = platformWith();
    render(<DesktopPlatformProvider factory={async () => platform}><TicketPreview value={settings} /></DesktopPlatformProvider>);
    const button = await screen.findByRole('button', { name: 'Imprimir en impresora de tickets' });
    fireEvent.click(button);
    await waitFor(() => expect(printJob).toHaveBeenCalledTimes(1));
    const request = printJob.mock.calls[0]![0] as unknown as { document: { facility: { logoReference?: string } }; options: { printerId?: string } };
    expect(request.document.facility.logoReference).toBe('ticket-logo');
    expect(request.options.printerId).toBe('Apollo_EC_PM_80320');
    expect(await screen.findByText('Enviado a la impresora de tickets.')).toBeTruthy();
  });

  it('falls back to the browser print dialog outside the app', () => {
    const print = vi.spyOn(window, 'print').mockImplementation(() => undefined);
    render(<TicketPreview value={settings} />);
    fireEvent.click(screen.getByRole('button', { name: 'Imprimir vista previa' }));
    expect(print).toHaveBeenCalled();
    print.mockRestore();
  });
});
