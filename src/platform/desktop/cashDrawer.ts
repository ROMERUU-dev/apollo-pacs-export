import type { DrawerReasonCode } from '@apollo/bridge-contract';
import { CashDrawerService } from '@apollo/react-integration';
import type { ApolloDesktopBridge } from '@apollo/bridge-client';

export type CashDrawerEvent = Extract<DrawerReasonCode, 'cash_opening' | 'cash_closing'>;

/**
 * Opens the cash drawer (EC Line RJ11) after a cash session is opened or closed. The Mac app only
 * accepts these two reasons with a grant naming the session, and pulses once per session/reason.
 * Returns a message for the UI when the drawer could not be opened; never throws, so the cash
 * operation itself is not affected.
 */
export async function openCashDrawerFor(bridge: ApolloDesktopBridge | undefined, canOpen: boolean, reason: CashDrawerEvent, cashSessionId: string): Promise<string | undefined> {
  if (!bridge || !canOpen) return undefined;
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
