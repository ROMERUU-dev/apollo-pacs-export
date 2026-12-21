import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

function fakeWindow(start: { screenX: number; screenY: number; outerWidth: number; outerHeight: number }, href = 'about:blank') {
  return { ...start, location: { href }, closed: false, focus: vi.fn(), moveTo: vi.fn(), resizeTo: vi.fn(), close() { this.closed = true; } };
}

describe('la ventana del visor recuerda dónde la dejó el médico', () => {
  beforeEach(() => { vi.resetModules(); vi.useFakeTimers(); localStorage.clear(); });
  afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

  it('abre la ventana nueva en la posición y tamaño de la anterior', async () => {
    const { openViewerWindow, closeViewerWindow, rememberedPlacement, viewerWindowIsOpen } = await import('./viewerWindow');
    const first = fakeWindow({ screenX: 1920, screenY: 0, outerWidth: 2560, outerHeight: 1400 });
    const open = vi.spyOn(window, 'open').mockReturnValue(first as unknown as Window);

    openViewerWindow({ left: 1920, top: 0, width: 2560, height: 1400 });
    // El médico la mueve y la hace más chica.
    Object.assign(first, { screenX: 2100, screenY: 80, outerWidth: 1800, outerHeight: 1100 });
    vi.advanceTimersByTime(1000);
    expect(rememberedPlacement()).toEqual({ left: 2100, top: 80, width: 1800, height: 1100 });

    // Abrir otro estudio con la ventana aún abierta la reutiliza sin moverla.
    openViewerWindow({ left: 1920, top: 0, width: 2560, height: 1400 });
    expect(open).toHaveBeenCalledTimes(1);
    expect(first.moveTo).toHaveBeenCalledTimes(1);

    // Firmar cierra solo el visor; la siguiente ventana aparece donde estaba la anterior.
    expect(closeViewerWindow()).toBe(true);
    expect(viewerWindowIsOpen()).toBe(false);
    const second = fakeWindow({ screenX: 2100, screenY: 80, outerWidth: 1800, outerHeight: 1100 });
    open.mockReturnValue(second as unknown as Window);
    openViewerWindow({ left: 1920, top: 0, width: 2560, height: 1400 });
    expect(open).toHaveBeenLastCalledWith('', 'belstrel-visor', 'popup=yes,left=2100,top=80,width=1800,height=1100');
  });

  it('sin dos pantallas ni posición guardada sigue abriendo una pestaña', async () => {
    const { openViewerWindow, rememberedPlacement } = await import('./viewerWindow');
    const tab = fakeWindow({ screenX: 0, screenY: 0, outerWidth: 1440, outerHeight: 900 });
    const open = vi.spyOn(window, 'open').mockReturnValue(tab as unknown as Window);
    openViewerWindow();
    vi.advanceTimersByTime(3000);
    expect(open).toHaveBeenCalledWith('', 'belstrel-visor');
    expect(rememberedPlacement()).toBeUndefined();
  });

  it('cada estudio abre su propia ventana (pestaña) y el mismo estudio no se duplica', async () => {
    const { openStudyViewerWindow, closeViewerWindow, viewerWindowIsOpen } = await import('./viewerWindow');
    const a = fakeWindow({ screenX: 0, screenY: 0, outerWidth: 1440, outerHeight: 900 });
    const b = fakeWindow({ screenX: 0, screenY: 0, outerWidth: 1440, outerHeight: 900 });
    const open = vi.spyOn(window, 'open').mockReturnValueOnce(a as unknown as Window).mockReturnValueOnce(b as unknown as Window);

    expect(openStudyViewerWindow('s1')?.reused).toBe(false);
    expect(openStudyViewerWindow('s2')?.reused).toBe(false);
    expect(open).toHaveBeenNthCalledWith(1, '', 'belstrel-visor-s1');
    expect(open).toHaveBeenNthCalledWith(2, '', 'belstrel-visor-s2');

    // Volver a abrir s1 solo lo trae al frente.
    const again = openStudyViewerWindow('s1');
    expect(again).toEqual({ win: a, reused: true });
    expect(open).toHaveBeenCalledTimes(2);
    expect(a.focus).toHaveBeenCalled();

    // Firmar s1 cierra solo s1.
    expect(closeViewerWindow('s1')).toBe(true);
    expect(a.closed).toBe(true);
    expect(viewerWindowIsOpen('s1')).toBe(false);
    expect(viewerWindowIsOpen('s2')).toBe(true);
  });

  it('tras recargar la lista, una ventana que ya muestra el estudio no se vuelve a cargar', async () => {
    const { openStudyViewerWindow } = await import('./viewerWindow');
    const existing = fakeWindow({ screenX: 0, screenY: 0, outerWidth: 1440, outerHeight: 900 }, 'https://pacs.local/ohif/apollo-full?StudyInstanceUIDs=1.2&apolloStudyId=s9');
    vi.spyOn(window, 'open').mockReturnValue(existing as unknown as Window);
    expect(openStudyViewerWindow('s9')?.reused).toBe(true);
  });
});
