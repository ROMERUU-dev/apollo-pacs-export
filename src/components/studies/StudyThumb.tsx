import { useEffect, useRef, useState } from 'react';

/**
 * Miniatura del estudio para la lista del médico: la primera imagen del estudio, renderizada por el
 * archivo (DICOMweb /rendered, misma sesión). Se pide solo cuando el renglón entra en pantalla y se
 * guarda en memoria, así la lista que se refresca cada 5 s no vuelve a pedirla. Si no hay imagen
 * todavía (estudio llegando), reintenta en el siguiente refresco.
 */

const DICOMWEB = '/dicom-web';
const SIZE = 96;
const cache = new Map<string, string>();
const pending = new Map<string, Promise<string | null>>();

const firstValue = (item: Record<string, { Value?: unknown[] }>, tag: string) => item?.[tag]?.Value?.[0] as string | undefined;

async function loadThumb(studyUid: string): Promise<string | null> {
  const q = await fetch(`${DICOMWEB}/studies/${encodeURIComponent(studyUid)}/instances?limit=1&includefield=0020000E`, {
    credentials: 'include',
    headers: { Accept: 'application/dicom+json' },
  });
  if (!q.ok) return null;
  const items = (await q.json()) as Record<string, { Value?: unknown[] }>[];
  const first = items?.[0];
  const series = first && firstValue(first, '0020000E');
  const sop = first && firstValue(first, '00080018');
  if (!series || !sop) return null;
  // Orthanc answers 400 to the browser's default <img> Accept header, so ask for JPEG explicitly.
  const r = await fetch(
    `${DICOMWEB}/studies/${encodeURIComponent(studyUid)}/series/${encodeURIComponent(series)}/instances/${encodeURIComponent(sop)}/rendered?viewport=${SIZE},${SIZE}`,
    { credentials: 'include', headers: { Accept: 'image/jpeg' } },
  );
  if (!r.ok) return null;
  return URL.createObjectURL(await r.blob());
}

function thumbFor(studyUid: string): Promise<string | null> {
  const hit = cache.get(studyUid);
  if (hit) return Promise.resolve(hit);
  let p = pending.get(studyUid);
  if (!p) {
    p = loadThumb(studyUid)
      .then((url) => { if (url) cache.set(studyUid, url); return url; })
      .catch(() => null)
      .finally(() => pending.delete(studyUid));
    pending.set(studyUid, p);
  }
  return p;
}

export function StudyThumb({ studyUid, instanceCount }: { studyUid?: string; instanceCount?: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [url, setUrl] = useState<string | undefined>(() => (studyUid ? cache.get(studyUid) : undefined));
  const [visible, setVisible] = useState(typeof IntersectionObserver === 'undefined');

  useEffect(() => {
    if (visible || !ref.current || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) { setVisible(true); io.disconnect(); }
    }, { rootMargin: '200px' });
    io.observe(ref.current);
    return () => io.disconnect();
  }, [visible]);

  useEffect(() => {
    if (!visible || !studyUid || url || !instanceCount) return;
    let alive = true;
    void thumbFor(studyUid).then((u) => { if (alive && u) setUrl(u); });
    return () => { alive = false; };
  }, [visible, studyUid, url, instanceCount]);

  return <span ref={ref} className="studylist__thumb" aria-hidden="true">
    {url ? <img src={url} alt="" /> : null}
  </span>;
}
