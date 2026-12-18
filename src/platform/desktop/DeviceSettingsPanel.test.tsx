import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { ApolloDesktopBridge } from '@apollo/bridge-client';
import type { DeviceProfile, PrinterInfo } from '@apollo/bridge-contract';
import { DeviceSettingsPanel } from './DeviceSettingsPanel';
import type { DesktopPlatform } from './types';

const logo = {
  assetId: 'ticket-logo' as const, logicalName: 'apollo-sintetico.png', width: 320, height: 120, fileSize: 2048,
  sha256: 'a'.repeat(64), updatedAt: '2026-07-10T00:00:00.000Z', status: 'ready' as const,
  previewURL: `apollo-reception-asset://ticket-logo?rev=${'a'.repeat(64)}`,
};

function nativePlatform(overrides: { logo?: boolean; drawer?: boolean } = {}) {
  let profile: DeviceProfile = {
    deviceId: 'test-imac', displayName: 'Test iMac', platform: 'macos', settingsWritable: true,
    selectedPrinterId: 'Apollo_EC_PM_80320', diagnosticDrawerEnabled: overrides.drawer ?? false,
    ticket: { width: '80mm', cutMode: 'partial', logoEnabled: overrides.logo ?? false, logoAlignment: 'center', ...(overrides.logo ? { logo } : {}) },
  };
  const bridge: ApolloDesktopBridge = {
    getVersion: vi.fn(async () => ({ bridgeVersion: 1 as const, protocol: 'apollo-desktop-bridge' as const })),
    getCapabilities: vi.fn(async () => ({ bridgeVersion: 1 as const, platform: 'macos' as const, capabilities: { printing: true, cashDrawer: overrides.drawer ?? false, printerStatus: false, deviceSettings: true } })),
    ping: vi.fn(async (nonce = '') => ({ pong: nonce, timestamp: '2026-07-10T00:00:00.000Z' })),
    listPrinters: vi.fn(async () => [{ id: 'Apollo_EC_PM_80320', name: 'EC Line EC-PM-80320', isDefault: true, supportedWidths: ['58mm', '80mm'] as PrinterInfo['supportedWidths'], connectionType: 'usb' as const, dpi: 203, cutModes: ['none', 'full', 'partial'] as NonNullable<PrinterInfo['cutModes']> }]),
    getPrinterStatus: vi.fn(async () => ({ printerId: 'Apollo_EC_PM_80320', state: 'ready' as const })),
    printTest: vi.fn(async () => ({ printJobId: crypto.randomUUID(), status: 'accepted' as const, acceptedAt: '2026-07-10T00:00:00.000Z' })),
    printJob: vi.fn(async (request: Parameters<ApolloDesktopBridge['printJob']>[0]) => ({ printJobId: request.printJobId, status: 'accepted' as const, acceptedAt: '2026-07-10T00:00:00.000Z' })),
    getDrawerStatus: vi.fn(async () => ({ state: 'unknown' as const })),
    openDrawer: vi.fn(async (request: Parameters<ApolloDesktopBridge['openDrawer']>[0]) => ({ actionId: request.actionId, status: 'pulse_sent' as const, reasonCode: request.reasonCode, performedAt: '2026-07-10T00:00:00.000Z' })),
    getDeviceProfile: vi.fn(async () => profile),
    updateDeviceProfile: vi.fn(async (update) => {
      profile = { ...profile, selectedPrinterId: update.printerId ?? profile.selectedPrinterId, ticket: { ...profile.ticket!, width: update.width ?? profile.ticket!.width, cutMode: update.cutMode ?? profile.ticket!.cutMode, logoEnabled: update.logoEnabled ?? profile.ticket!.logoEnabled, logoAlignment: update.logoAlignment ?? profile.ticket!.logoAlignment } };
      return profile;
    }),
    selectTicketLogo: vi.fn(async () => { profile = { ...profile, ticket: { ...profile.ticket!, logoEnabled: true, logo } }; return logo; }),
    removeTicketLogo: vi.fn(async () => { profile = { ...profile, ticket: { ...profile.ticket!, logoEnabled: false, logo: undefined } }; return { removed: true }; }),
  };
  const platform: DesktopPlatform = { bridge, status: { environment: 'macos', bridgeState: 'connected', capabilities: { printing: true, cashDrawer: overrides.drawer ?? false, printerStatus: false, deviceSettings: true } } };
  return { bridge, platform };
}

describe('DeviceSettingsPanel', () => {
  it('keeps native device actions unavailable in a normal browser', () => {
    const platform: DesktopPlatform = { bridge: {} as ApolloDesktopBridge, status: { environment: 'browser', bridgeState: 'unavailable', capabilities: { printing: false, cashDrawer: false, printerStatus: false, deviceSettings: false } } };
    render(<DeviceSettingsPanel platform={platform} />);
    expect(screen.getByText('Configuración nativa no disponible')).toBeVisible();
    expect(screen.queryByRole('button', { name: /cajón|png|imprimir/i })).not.toBeInTheDocument();
  });

  it('lists the supported printer and submits one structured synthetic receipt', async () => {
    const { bridge, platform } = nativePlatform();
    render(<DeviceSettingsPanel platform={platform} />);
    expect(await screen.findByRole('option', { name: /EC Line EC-PM-80320 · usb/ })).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Imprimir prueba' }));
    await waitFor(() => expect(bridge.printJob).toHaveBeenCalledTimes(1));
    expect(bridge.printJob).toHaveBeenCalledWith(expect.objectContaining({ document: expect.objectContaining({ reference: 'TEST-0001' }), options: expect.objectContaining({ cutMode: 'partial', width: '80mm' }) }));
    const submitted = vi.mocked(bridge.printJob).mock.calls[0]![0];
    expect(submitted.document).not.toHaveProperty('customer');
    expect(await screen.findByText(/Trabajo aceptado/)).toBeVisible();
  });

  it('selects, previews, replaces and removes a PNG through high-level bridge calls', async () => {
    const { bridge, platform } = nativePlatform();
    render(<DeviceSettingsPanel platform={platform} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Seleccionar PNG' }));
    expect(await screen.findByRole('img', { name: 'Preview del logo del ticket' })).toHaveAttribute('src', logo.previewURL);
    expect(screen.getByText('320 × 120 px')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Reemplazar' }));
    await waitFor(() => expect(bridge.selectTicketLogo).toHaveBeenCalledTimes(2));
    fireEvent.click(screen.getByRole('button', { name: 'Eliminar' }));
    await waitFor(() => expect(bridge.removeTicketLogo).toHaveBeenCalledTimes(1));
    expect(await screen.findByRole('button', { name: 'Seleccionar PNG' })).toBeVisible();
  });

  it('shows a two-step drawer diagnostic only when native Debug reports it enabled', async () => {
    const hidden = nativePlatform({ drawer: false });
    const first = render(<DeviceSettingsPanel platform={hidden.platform} />);
    await screen.findByText('Impresora y ticket');
    expect(screen.queryByRole('button', { name: /Abrir cajón/ })).not.toBeInTheDocument();
    first.unmount();

    const enabled = nativePlatform({ drawer: true });
    render(<DeviceSettingsPanel platform={enabled.platform} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Abrir cajón de prueba' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar TEST OPEN DRAWER' }));
    await waitFor(() => expect(enabled.bridge.openDrawer).toHaveBeenCalledTimes(1));
    expect(enabled.bridge.openDrawer).toHaveBeenCalledWith(expect.objectContaining({ authorizationGrant: 'apollo-debug-local-opt-in', reasonCode: 'supervisor_override' }));
    expect(screen.getByText(/Resultado físico desconocido/)).toBeVisible();
  });
});
