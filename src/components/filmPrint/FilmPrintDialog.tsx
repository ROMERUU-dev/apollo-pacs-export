import { useEffect, useMemo, useState } from 'react';
import {
  FILM_LAYOUTS, MAX_FILM_COPIES, filmPrinterWarning, listStudyImages, printFilm,
  type FilmLayout, type FilmPrinterStatus, type StudyImage,
} from '../../api/filmPrint';
import type { StudySummary } from '../../api/studies';

interface Props {
  study: StudySummary;
  printer?: FilmPrinterStatus;
  onClose: () => void;
  /** Injected in tests. */
  loadImages?: (studyInstanceUid: string) => Promise<StudyImage[]>;
  send?: typeof printFilm;
}

/**
 * "Imprimir placa": pick up to four images of the study, a layout and copies, and send them to the
 * film printer through the API (DICOM Print). The printer uses the window stored in each image.
 */
export function FilmPrintDialog({ study, printer, onClose, loadImages = listStudyImages, send = printFilm }: Props) {
  const [images, setImages] = useState<StudyImage[]>();
  const [selected, setSelected] = useState<string[]>([]);
  const [layout, setLayout] = useState<FilmLayout>('1x1');
  const [copies, setCopies] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [done, setDone] = useState<string>();
  const capacity = FILM_LAYOUTS.find((item) => item.value === layout)?.capacity ?? 1;
  const warning = filmPrinterWarning(printer);

  useEffect(() => {
    let active = true;
    if (!study.studyInstanceUid) { setImages([]); setError('El estudio no tiene identificador DICOM.'); return; }
    loadImages(study.studyInstanceUid)
      .then((items) => {
        if (!active) return;
        setImages(items);
        if (items.length === 1) setSelected([items[0].sopInstanceUid]);
      })
      .catch((e: Error) => { if (active) { setImages([]); setError(e.message); } });
    return () => { active = false; };
  }, [loadImages, study.studyInstanceUid]);

  // Shrinking the layout drops the images that no longer fit, keeping the first ones chosen.
  useEffect(() => { setSelected((current) => current.slice(0, capacity)); }, [capacity]);

  const order = useMemo(() => new Map(selected.map((uid, index) => [uid, index + 1])), [selected]);

  function toggle(uid: string) {
    setDone(undefined); setError(undefined);
    setSelected((current) => {
      if (current.includes(uid)) return current.filter((item) => item !== uid);
      if (current.length >= capacity) return capacity === 1 ? [uid] : current;
      return [...current, uid];
    });
  }

  async function submit() {
    if (!selected.length) { setError('Elige al menos una imagen.'); return; }
    setBusy(true); setError(undefined); setDone(undefined);
    try {
      const result = await send(study.id, selected.map((sopInstanceUid) => ({ sopInstanceUid })), layout, copies);
      const plural = result.images === 1 ? 'imagen' : 'imágenes';
      setDone(`Placa enviada a la impresora (${result.images} ${plural}, ${copies} ${copies === 1 ? 'copia' : 'copias'}, ${result.filmSize}).${result.warnings.length ? ` Aviso: ${result.warnings.join(' ')}` : ''}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No fue posible imprimir la placa.');
    } finally { setBusy(false); }
  }

  return <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) onClose(); }}>
    <section className="apollo-dialog film-print-dialog" role="dialog" aria-modal="true" aria-labelledby="film-print-title">
      <header>
        <div><span className="panel-kicker">PLACA 10x12</span><h2 id="film-print-title">Imprimir placa</h2>
          <p>{study.patientName}{study.accessionNumber ? ` · ${study.accessionNumber}` : ''} · {study.description}</p></div>
        <button className="icon-action" aria-label="Cerrar" onClick={onClose} disabled={busy}>×</button>
      </header>
      {warning && <div className="inline-notice warning">{warning}</div>}
      {error && <div className="inline-notice error">{error}</div>}
      {done && <div className="inline-notice success" role="status">{done}</div>}

      <div className="film-print-options">
        <label>Acomodo<select value={layout} onChange={(event) => setLayout(event.target.value as FilmLayout)} disabled={busy}>
          {FILM_LAYOUTS.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
        </select></label>
        <label>Copias<input type="number" min={1} max={MAX_FILM_COPIES} value={copies} disabled={busy}
          onChange={(event) => setCopies(Math.min(MAX_FILM_COPIES, Math.max(1, Number(event.target.value) || 1)))} /></label>
        <span className="film-print-count">{selected.length} de {capacity} {capacity === 1 ? 'imagen' : 'imágenes'}</span>
      </div>

      {images === undefined && <p className="dialog-state">Cargando imágenes…</p>}
      {images?.length === 0 && !error && <p className="dialog-state">Este estudio no tiene imágenes para imprimir.</p>}
      {!!images?.length && <ul className="film-print-grid" aria-label="Imágenes del estudio">
        {images.map((image) => {
          const position = order.get(image.sopInstanceUid);
          return <li key={image.sopInstanceUid}>
            <button type="button" className={position ? 'film-print-thumb selected' : 'film-print-thumb'} aria-pressed={!!position}
              onClick={() => toggle(image.sopInstanceUid)} disabled={busy}
              title={`${image.seriesDescription ?? 'Serie'}${image.instanceNumber !== undefined ? ` · imagen ${image.instanceNumber}` : ''}`}>
              <img src={image.thumbnailUrl} alt={`Imagen ${image.instanceNumber ?? ''}`.trim()} loading="lazy" />
              {position && <b>{position}</b>}
              <small>{image.seriesDescription ?? 'Serie'}{image.instanceNumber !== undefined ? ` · ${image.instanceNumber}` : ''}</small>
            </button>
          </li>;
        })}
      </ul>}

      <p className="form-note">Se imprime con la ventana guardada en cada imagen y una franja con nombre, expediente y fecha.</p>
      <div className="dialog-actions">
        <button className="secondary-action" onClick={onClose} disabled={busy}>Cerrar</button>
        <button className="primary-action" onClick={() => void submit()} disabled={busy || !selected.length}>{busy ? 'Enviando…' : 'Imprimir placa'}</button>
      </div>
    </section>
  </div>;
}
