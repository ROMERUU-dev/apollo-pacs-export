/**
 * Imprime un PDF de la API (p. ej. el reporte firmado) sin salir de la pantalla.
 *
 * - En la app Mac de recepción (WKWebView con el puente nativo) la ventana `…&print=1` la toma la
 *   app y abre el diálogo de impresión de macOS, igual que el botón Imprimir del visor.
 * - En un navegador se descarga con la sesión, se carga en un iframe oculto y se llama a print();
 *   si el navegador no lo permite, se abre el PDF en una pestaña.
 */
export const inMacApp = (): boolean =>
  !!(window as unknown as { webkit?: { messageHandlers?: { apolloBridge?: unknown } } }).webkit?.messageHandlers?.apolloBridge;

export class PdfPrintError extends Error {}

export async function printApiPdf(url: string, notFoundMessage: string): Promise<void> {
  if (inMacApp()) {
    window.open(`${url}${url.includes('?') ? '&' : '?'}print=1`, '_blank');
    return;
  }
  const response = await fetch(url, { credentials: 'include', headers: { Accept: 'application/pdf' } });
  if (!response.ok) {
    throw new PdfPrintError(response.status === 404 ? notFoundMessage : `No se pudo abrir el PDF (error ${response.status}).`);
  }
  const blobUrl = URL.createObjectURL(await response.blob());
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:1px;height:1px;border:0;opacity:0;';
  frame.src = blobUrl;
  document.body.appendChild(frame);
  await new Promise<void>((resolve) => {
    frame.onload = () => {
      window.setTimeout(() => {
        try {
          frame.contentWindow?.focus();
          frame.contentWindow?.print();
        } catch {
          window.open(blobUrl, '_blank');
        }
        window.setTimeout(() => { frame.remove(); URL.revokeObjectURL(blobUrl); }, 60_000);
        resolve();
      }, 300);
    };
  });
}
