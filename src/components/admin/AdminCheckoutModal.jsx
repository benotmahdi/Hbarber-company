import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Minus, Plus, Receipt, X } from 'lucide-react';
import { formatPrice } from '../../utils/salon.js';

export default function AdminCheckoutModal({
  reservation,
  products,
  t,
  onClose,
  onConfirmCheckout
}) {
  const [qtyMap, setQtyMap] = useState({});
  const [markCompleted, setMarkCompleted] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!reservation) return;
    const initial = {};
    for (const item of reservation.requestedProducts || []) {
      const prod = products.find((p) => p.id === item.id);
      const maxStock = Number(prod?.stock || 0);
      initial[item.id] = Math.min(maxStock, Math.max(0, Number(item.qty || 1)));
    }
    setQtyMap(initial);
    setMarkCompleted(true);
  }, [reservation, products]);

  const servicesAmount = Number(
    reservation?.servicesFinalPrice ?? reservation?.rawServicesPrice ?? 0
  );

  const soldItems = useMemo(() => {
    const out = [];
    for (const p of products) {
      const q = Number(qtyMap[p.id] || 0);
      if (q > 0) out.push({ id: p.id, name: p.name, qty: q, unitPrice: Number(p.price || 0) });
    }
    return out;
  }, [products, qtyMap]);

  const productsTotal = useMemo(
    () => soldItems.reduce((sum, x) => sum + x.unitPrice * x.qty, 0),
    [soldItems]
  );
  const totalDue = servicesAmount + productsTotal;

  if (!reservation) return null;

  const adjustQty = (prod, delta) => {
    setQtyMap((prev) => {
      const stock = Number(prod.stock || 0);
      const next = Math.max(0, Math.min(stock, (prev[prod.id] || 0) + delta));
      const copy = { ...prev };
      if (next <= 0) delete copy[prod.id];
      else copy[prod.id] = next;
      return copy;
    });
  };

  const handleSubmit = async () => {
    setSubmitting(true);
    try {
      await onConfirmCheckout({
        reservation,
        soldItems: soldItems.map((i) => ({ id: i.id, qty: i.qty })),
        markCompleted
      });
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  const modalContent = (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Encaissement caisse"
    >
      <div className="max-w-lg w-full max-h-[90vh] overflow-y-auto rounded-3xl bg-[#0B0B0D] border border-emerald-500/35 p-5 space-y-4">
        <div className="flex items-center justify-between gap-3 border-b border-white/10 pb-3">
          <div className="flex items-center gap-2">
            <Receipt className="w-5 h-5 text-[#00E676]" />
            <div>
              <div className="font-display text-lg font-extrabold">{t.checkoutBtn}</div>
              <div className="text-xs font-mono text-[#00E676]">
                {reservation.id} • {reservation.clientName}
              </div>
            </div>
          </div>
          <button
            type="button"
            aria-label="Fermer"
            onClick={onClose}
            className="p-1.5 rounded-xl bg-white/5 hover:bg-white/10"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-3.5 rounded-2xl bg-black/60 border border-white/10 space-y-1.5 text-xs">
          <div className="flex justify-between text-neutral-300">
            <span>Prestations ({(reservation.serviceNames || []).join(' + ')})</span>
            <span className="font-bold">{formatPrice(servicesAmount, t.locale)} DZD</span>
          </div>
          <div className="flex justify-between text-neutral-400">
            <span>Articles / Boissons sélectionnés</span>
            <span>{formatPrice(productsTotal, t.locale)} DZD</span>
          </div>
          <div className="flex justify-between pt-2 border-t border-white/10 font-display text-base font-extrabold text-[#00E676]">
            <span>Total à encaisser</span>
            <span>{formatPrice(totalDue, t.locale)} DZD</span>
          </div>
        </div>

        <div className="space-y-2">
          <div className="text-xs font-bold text-neutral-400">
            Articles & Boissons comptoir (stock déduit au paiement)
          </div>
          <div className="max-h-56 overflow-y-auto space-y-1.5 pr-1">
            {products.map((p) => {
              const stock = Number(p.stock || 0);
              const q = qtyMap[p.id] || 0;
              return (
                <div
                  key={p.id}
                  className={`p-2.5 rounded-xl border flex items-center justify-between gap-2 text-xs ${
                    q > 0 ? 'border-[#00E676]/60 bg-emerald-500/10' : 'border-white/10 bg-black/40'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="font-bold truncate">{p.name}</div>
                    <div className="text-[11px] text-neutral-400">
                      {formatPrice(p.price, t.locale)} DZD • Stock: {stock}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={q <= 0}
                      onClick={() => adjustQty(p, -1)}
                      className="w-7 h-7 rounded-lg bg-white/10 flex items-center justify-center disabled:opacity-30"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <span className="w-5 text-center font-extrabold">{q}</span>
                    <button
                      type="button"
                      disabled={q >= stock}
                      onClick={() => adjustQty(p, 1)}
                      className="w-7 h-7 rounded-lg bg-[#00E676] text-[#050505] flex items-center justify-center disabled:opacity-30"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <label className="flex items-center gap-2 text-xs font-bold text-neutral-300 cursor-pointer">
          <input
            type="checkbox"
            checked={markCompleted}
            onChange={(e) => setMarkCompleted(e.target.checked)}
            className="accent-[#00E676] w-4 h-4"
          />
          Marquer le rendez-vous comme « Terminé »
        </label>

        <div className="flex gap-2 justify-end pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2.5 rounded-xl bg-white/10 text-xs font-bold"
          >
            {t.backBtn}
          </button>
          <button
            type="button"
            disabled={submitting}
            onClick={handleSubmit}
            className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#00E676] text-[#050505] text-xs font-extrabold disabled:opacity-40"
          >
            <Check className="w-4 h-4" />
            {submitting ? '...' : `${t.confirmPayment} (${formatPrice(totalDue, t.locale)} DZD)`}
          </button>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
}
