import { foldText } from '../../domain/reception';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { operationsApi, type CatalogItem, type Charge, type Order } from '../../api/operations';
import { AdjustmentFields, adjustmentFormToRequest, emptyAdjustmentForm } from './AdjustmentFields';

export function ResolveFinancialReviewDialog({ order, onClose, onResolved }: {
  order: Order;
  onClose: () => void;
  onResolved: (charge: Charge) => Promise<void>;
}) {
  const [offerings, setOfferings] = useState<CatalogItem[]>();
  const [loadError, setLoadError] = useState('');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<CatalogItem>();
  const [applyAdjustment, setApplyAdjustment] = useState(false);
  const [form, setForm] = useState(emptyAdjustmentForm());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    operationsApi.catalog(true).then(setOfferings).catch((requestError: Error) => setLoadError(requestError.message));
  }, []);

  const matches = useMemo(() => {
    const words = foldText(search).split(/\s+/).filter(Boolean);
    if (!words.length) return offerings ?? [];
    return (offerings ?? []).filter((item) => {
      const haystack = foldText(`${item.name} ${item.code}`);
      return words.every((word) => haystack.includes(word));
    });
  }, [offerings, search]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected) { setError('Elige el estudio del que se toma el precio.'); return; }
    let adjustment;
    if (applyAdjustment) {
      const parsed = adjustmentFormToRequest(form);
      if ('error' in parsed) { setError(parsed.error); return; }
      adjustment = parsed;
    }
    setBusy(true); setError('');
    try {
      const charge = await operationsApi.resolveFinancialReview(order.id, { catalog_item_id: selected.id, adjustment });
      await onResolved(charge);
      onClose();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'No se pudo asignar el precio.');
    } finally { setBusy(false); }
  }

  return <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <section className="apollo-dialog" role="dialog" aria-modal="true" aria-labelledby="resolve-review-dialog-title">
      <header>
        <div><span className="panel-kicker">Asignar precio</span><h2 id="resolve-review-dialog-title">{order.description ?? 'Estudio'}</h2>
          <p>Accession {order.accession_number} · Sin precio</p></div>
        <button className="icon-action" aria-label="Cerrar" onClick={onClose}>×</button>
      </header>
      {error && <div className="inline-notice error">{error}</div>}

      <form className="patient-form" onSubmit={submit}>
        {!selected && <>
          <label>Tomar el precio de
            <input autoFocus value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar estudio…" />
          </label>
          {loadError && <p className="dialog-state error">{loadError}</p>}
          {!loadError && offerings === undefined && <p className="dialog-state">Cargando…</p>}
          <div className="patient-results">
            {matches.map((item) => <button type="button" key={item.id} onClick={() => setSelected(item)}>
              <span><b>{item.name}</b><small>{item.code}</small></span><span>${item.amount} {item.currency}</span>
            </button>)}
          </div>
        </>}

        {selected && <div className="component-row">
          <span className="modality-chip">{selected.modality ?? '—'}</span>
          <span><b>{selected.name}</b><small>${selected.amount} {selected.currency}</small></span>
          <button type="button" className="row-action" onClick={() => setSelected(undefined)}>Cambiar</button>
        </div>}

        {selected && <label className="checkbox-row">
          <input type="checkbox" checked={applyAdjustment} onChange={(event) => setApplyAdjustment(event.target.checked)} />
          Aplicar descuento, cortesía o apoyo social
        </label>}

        {selected && applyAdjustment && <AdjustmentFields form={form} onChange={setForm} />}

        {selected && <button className="primary-action" disabled={busy}>{busy ? 'Guardando…' : 'Asignar precio'}</button>}
      </form>
    </section>
  </div>;
}
