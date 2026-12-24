import type { DrawerReasonCode } from '@apollo/bridge-contract';
import { CashDrawerService } from '@apollo/react-integration';
import type { ApolloDesktopBridge } from '@apollo/bridge-client';
import type { DesktopStatus } from './types';

export type CashDrawerEvent = Extract<DrawerReasonCode, 'cash_opening' | 'cash_closing' | 'supervisor_override'>;

/**
 * Opens the cash drawer (EC Line RJ11) after a cash session is opened or closed. The Mac app only
 * accepts these two reasons with a grant naming the session, and pulses once per session/reason.
 * `supervisor_override` opens once per call: the "Abrir cajón" button, refunds and every cash charge.
 * The installed Mac app rejects `cash_payment`, so charges use it too.
 * Returns a message for the UI when the drawer could not be opened; never throws, so the cash
 * operation itself is not affected. Outside the Mac app it does nothing.
 */
export async function openCashDrawerFor(bridge: ApolloDesktopBridge | undefined, status: DesktopStatus, reason: CashDrawerEvent, cashSessionId: string): Promise<string | undefined> {
  if (!bridge || status.environment !== 'macos') return undefined;
  if (!status.capabilities.cashDrawer) return 'No se abrió el cajón: el cajón no está activado en esta Mac o la impresora no está lista.';
  try {
    const service = new CashDrawerService(bridge, {
      requestDrawerGrant: async (reasonCode) => ({ actionId: crypto.randomUUID(), authorizationGrant: `cash-session:${cashSessionId}`, reasonCode }),
    });
    await service.openAuthorized(reason, { cashSessionId });
    return undefined;
  } catch (error) {
    return `No se abrió el cajón: ${error instanceof Error ? error.message : 'error desconocido'}`;
  }
}
