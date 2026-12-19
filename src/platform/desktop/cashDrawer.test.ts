import { describe, expect, it, vi } from 'vitest';
import type { ApolloDesktopBridge } from '@apollo/bridge-client';
import { openCashDrawerFor } from './cashDrawer';
import type { DesktopStatus } from './types';

const mac = (cashDrawer = true): DesktopStatus => ({ environment: 'macos', bridgeState: 'connected', capabilities: { printing: true, cashDrawer, printerStatus: false, deviceSettings: true } });

const session = 'a1b2c3d4-0000-4000-8000-000000000001';

function bridge(openDrawer = vi.fn(async (request: { actionId: string; reasonCode: string }) => ({ actionId: request.actionId, status: 'pulse_sent' as const, reasonCode: request.reasonCode, performedAt: '2026-12-19T00:00:00.000Z' }))) {
  return { bridge: { getCapabilities: vi.fn(async () => ({ bridgeVersion: 1, platform: 'macos', capabilities: { printing: true, cashDrawer: true, printerStatus: false, deviceSettings: true } })), openDrawer } as unknown as ApolloDesktopBridge, openDrawer };
}

describe('openCashDrawerFor', () => {
  it('opens the drawer with a grant naming the cash session', async () => {
    const { bridge: b, openDrawer } = bridge();
    expect(await openCashDrawerFor(b, mac(), 'cash_opening', session)).toBeUndefined();
    expect(openDrawer).toHaveBeenCalledWith(expect.objectContaining({ reasonCode: 'cash_opening', authorizationGrant: `cash-session:${session}` }));
  });

  it('does nothing outside the Mac app and explains a missing drawer', async () => {
    const { bridge: b, openDrawer } = bridge();
    expect(await openCashDrawerFor(undefined, mac(), 'cash_closing', session)).toBeUndefined();
    expect(await openCashDrawerFor(b, { ...mac(), environment: 'browser' }, 'cash_closing', session)).toBeUndefined();
    expect(await openCashDrawerFor(b, mac(false), 'cash_closing', session)).toMatch(/no está activado/);
    expect(openDrawer).not.toHaveBeenCalled();
  });

  it('reports a failure without throwing', async () => {
    const { bridge: b } = bridge(vi.fn(async () => { throw new Error('ALTOS abierto'); }));
    expect(await openCashDrawerFor(b, mac(), 'cash_closing', session)).toBe('No se abrió el cajón: ALTOS abierto');
  });
});
