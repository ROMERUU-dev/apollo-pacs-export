import { useMemo } from 'react';
import QRCode from 'qrcode';

/** Matriz del QR (sin dependencias del navegador, se puede probar). */
export function qrMatrix(text: string): boolean[][] {
  const { modules } = QRCode.create(text, { errorCorrectionLevel: 'M' });
  return Array.from({ length: modules.size }, (_, row) => Array.from({ length: modules.size }, (_, col) => Boolean(modules.get(row, col))));
}

/**
 * QR dibujado como SVG en la página (sin imágenes data: que el CSP de producción podría bloquear).
 * El margen blanco de 4 módulos es el que piden los lectores de los celulares.
 */
export function QrCode({ value, size = 240, title = 'Código QR' }: { value: string; size?: number; title?: string }) {
  const { path, dimension } = useMemo(() => {
    const matrix = qrMatrix(value);
    const margin = 4;
    let d = '';
    matrix.forEach((row, y) => row.forEach((dark, x) => { if (dark) d += `M${x + margin} ${y + margin}h1v1h-1z`; }));
    return { path: d, dimension: matrix.length + margin * 2 };
  }, [value]);
  return <svg className="qr-code" role="img" aria-label={title} width={size} height={size} viewBox={`0 0 ${dimension} ${dimension}`} shapeRendering="crispEdges" xmlns="http://www.w3.org/2000/svg">
    <title>{title}</title>
    <rect width={dimension} height={dimension} fill="#fff" />
    <path d={path} fill="#000" />
  </svg>;
}

/** Descarga el QR como PNG para mandarlo o imprimirlo desde otra app. */
export async function downloadQrPng(svg: SVGSVGElement, fileName: string, pixels = 768): Promise<void> {
  const markup = new XMLSerializer().serializeToString(svg);
  const url = URL.createObjectURL(new Blob([markup], { type: 'image/svg+xml' }));
  try {
    const image = new Image();
    await new Promise<void>((resolve, reject) => { image.onload = () => resolve(); image.onerror = () => reject(new Error('No se pudo generar la imagen del QR.')); image.src = url; });
    const canvas = document.createElement('canvas');
    canvas.width = pixels; canvas.height = pixels;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('No se pudo generar la imagen del QR.');
    context.imageSmoothingEnabled = false;
    context.drawImage(image, 0, 0, pixels, pixels);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!blob) throw new Error('No se pudo generar la imagen del QR.');
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob); link.download = fileName;
    document.body.appendChild(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
  } finally { URL.revokeObjectURL(url); }
}
