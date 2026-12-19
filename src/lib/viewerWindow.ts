/**
 * Ventana del visor del médico, con soporte de dos pantallas.
 *
 * El médico tiene la lista de estudios en una pantalla (la lateral) y lee en la otra (la del iMac).
 * Con la API Window Management de Chrome/Edge, el visor se abre como ventana aparte, ya del tamaño
 * de la otra pantalla, y siempre la MISMA ventana: abrir otro estudio la reutiliza en lugar de ir
 * sumando pestañas. Sin esa API (Safari, Firefox o permiso negado) se comporta como antes: una
 * pestaña con nombre fijo que también se reutiliza.
 */

export const VIEWER_WINDOW_NAME = 'belstrel-visor';

export interface ScreenLike {
  availLeft: number;
  availTop: number;
  availWidth: number;
  availHeight: number;
  left?: number;
  top?: number;
  isPrimary?: boolean;
  isInternal?: boolean;
  label?: string;
}

interface ScreenDetailsLike {
  screens: ScreenLike[];
  currentScreen: ScreenLike;
  addEventListener?: (type: string, cb: () => void) => void;
}

type WindowWithScreens = Window & { getScreenDetails?: () => Promise<ScreenDetailsLike> };

export interface ViewerPlacement {
  left: number;
  top: number;
  width: number;
  height: number;
}

function sameScreen(a: ScreenLike, b: ScreenLike): boolean {
  return a === b || (a.availLeft === b.availLeft && a.availTop === b.availTop && a.availWidth === b.availWidth && a.availHeight === b.availHeight);
}

/**
 * Pantalla para el visor: cualquiera que no sea la de la lista. Prefiere la del propio equipo
 * (iMac = interna), luego la principal y si no, la más grande.
 */
export function pickViewerScreen(screens: ScreenLike[], current: ScreenLike): ScreenLike | undefined {
  const others = screens.filter((s) => !sameScreen(s, current));
  if (!others.length) return undefined;
  return others.find((s) => s.isInternal)
    ?? others.find((s) => s.isPrimary)
    ?? [...others].sort((a, b) => b.availWidth * b.availHeight - a.availWidth * a.availHeight)[0];
}

export function placementFor(screen: ScreenLike): ViewerPlacement {
  return { left: screen.availLeft, top: screen.availTop, width: screen.availWidth, height: screen.availHeight };
}

export function windowFeatures(p: ViewerPlacement): string {
  return `popup=yes,left=${p.left},top=${p.top},width=${p.width},height=${p.height}`;
}

export function screensApiAvailable(): boolean {
  return typeof (window as WindowWithScreens).getScreenDetails === 'function';
}

/** 'granted' | 'prompt' | 'denied' | 'unsupported'. Never prompts. */
export async function screensPermission(): Promise<string> {
  if (!screensApiAvailable()) return 'unsupported';
  try {
    const status = await navigator.permissions.query({ name: 'window-management' as PermissionName });
    return status.state;
  } catch {
    return 'prompt';
  }
}

/**
 * Lee las pantallas y devuelve dónde poner el visor (o undefined con una sola pantalla). Si el
 * permiso aún no se ha dado, el navegador lo pide: llamarlo desde un clic.
 */
export async function resolveViewerPlacement(onChange?: () => void): Promise<ViewerPlacement | undefined> {
  const w = window as WindowWithScreens;
  if (!w.getScreenDetails) return undefined;
  const details = await w.getScreenDetails();
  if (onChange) details.addEventListener?.('screenschange', onChange);
  const target = pickViewerScreen(details.screens, details.currentScreen);
  return target ? placementFor(target) : undefined;
}

/**
 * Abre (o reutiliza) la ventana del visor SIN navegarla todavía. Debe llamarse de forma síncrona
 * dentro del clic para que el bloqueador de ventanas emergentes la permita.
 */
export function openViewerWindow(placement?: ViewerPlacement): Window | null {
  const win = placement
    ? window.open('', VIEWER_WINDOW_NAME, windowFeatures(placement))
    : window.open('', VIEWER_WINDOW_NAME);
  if (win && placement) {
    // Si la ventana ya existía, window.open no la mueve: llevarla a la otra pantalla.
    try {
      win.moveTo(placement.left, placement.top);
      win.resizeTo(placement.width, placement.height);
    } catch {
      /* el navegador puede negarlo; la ventana se queda donde está */
    }
  }
  try { win?.focus(); } catch { /* ignore */ }
  return win;
}
