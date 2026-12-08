'use client';

import { useState } from 'react';
import { ReceiptText, RotateCcw } from 'lucide-react';
import { QrScannerBox } from '@/components/QrScannerBox';
import { useInventory } from '@/lib/mockStore';
import { Variant } from '@/lib/types';

export default function SalesAndReturnsPage() {
  const { stores, variants, balances, activeStoreId, recordSaleOrReturn } = useInventory();
  const [storeId, setStoreId] = useState(activeStoreId);
  const [mode, setMode] = useState<'SALE' | 'RETURN'>('SALE');
  const [selectedVariant, setSelectedVariant] = useState<Variant | null>(null);
  const [qty, setQty] = useState(1);
  const [reference, setReference] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const handleScan = (rawSku: string) => {
    setFeedback(null);
    const sku = rawSku.trim().toUpperCase();
    const found = variants.find((v) => v.sku.toUpperCase() === sku);
    if (!found) {
      setFeedback({ type: 'err', text: `SKU ${sku} not found in catalog.` });
      return;
    }
    setSelectedVariant(found);
    setQty(1);
  };

  const currentAvail = selectedVariant
    ? balances.find((b) => b.storeId === storeId && b.variantId === selectedVariant.id)
        ?.availableQty ?? 0
    : 0;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedVariant) {
      setFeedback({ type: 'err', text: 'Scan or select a garment SKU first.' });
      return;
    }
    const res = recordSaleOrReturn(storeId, selectedVariant.id, mode, qty, reference);
    if (!res.ok) {
      setFeedback({ type: 'err', text: res.error ?? 'Could not update stock.' });
      return;
    }
    setFeedback({
      type: 'ok',
      text: `${mode === 'SALE' ? 'Sold' : 'Returned'} ${qty} × ${selectedVariant.sku} and logged to audit ledger.`,
    });
    setReference('');
  };

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="text-2xl font-semibold text-stone-900">Counter Sales & Returns</h1>
        <p className="text-sm text-stone-600">
          Scan a garment tag to deduct sold pieces or restock customer returns at the active store.
        </p>
      </div>

      <div className="bg-white border border-stone-200 rounded-xl p-5 grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label className="block text-xs font-semibold uppercase text-stone-500 mb-1">
            Store Location
          </label>
          <select
            value={storeId}
            onChange={(e) => setStoreId(e.target.value)}
            className="w-full border border-stone-300 rounded-lg px-3 py-2 text-sm bg-[#FAF7F2]"
          >
            {stores.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-semibold uppercase text-stone-500 mb-1">
            Transaction Type
          </label>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setMode('SALE')}
              className={`py-2 px-3 rounded-lg text-xs font-bold border flex items-center justify-center gap-1.5 ${
                mode === 'SALE'
                  ? 'bg-[#1C1B1A] text-[#FAF7F2] border-[#1C1B1A]'
                  : 'bg-white text-stone-700 border-stone-300'
              }`}
            >
              <ReceiptText className="w-3.5 h-3.5" /> Sale (-Qty)
            </button>
            <button
              type="button"
              onClick={() => setMode('RETURN')}
              className={`py-2 px-3 rounded-lg text-xs font-bold border flex items-center justify-center gap-1.5 ${
                mode === 'RETURN'
                  ? 'bg-[#B69352] text-[#1C1B1A] border-[#B69352]'
                  : 'bg-white text-stone-700 border-stone-300'
              }`}
            >
              <RotateCcw className="w-3.5 h-3.5" /> Return (+Qty)
            </button>
          </div>
        </div>
      </div>

      <QrScannerBox onScan={handleScan} placeholder="Scan sold or returned garment SKU" />

      {feedback && (
        <div
          className={`rounded-xl p-3.5 text-sm border ${
            feedback.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-800'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {selectedVariant && (
        <form onSubmit={handleSubmit} className="bg-white border border-stone-200 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-stone-100 pb-3">
            <div>
              <span className="font-mono text-xs font-bold">{selectedVariant.sku}</span>
              <p className="font-semibold text-stone-900">
                {selectedVariant.styleName} • {selectedVariant.color} ({selectedVariant.size})
              </p>
            </div>
            <div className="text-right">
              <p className="text-xs text-stone-500">Current Store Stock</p>
              <p className="text-lg font-bold text-stone-900">{currentAvail}</p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold uppercase text-stone-500 mb-1">
                Quantity
              </label>
              <input
                type="number"
                min={1}
                value={qty}
                onChange={(e) => setQty(Math.max(1, Number(e.target.value)))}
                className="w-full border border-stone-300 rounded-lg px-3 py-2 text-sm font-semibold"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase text-stone-500 mb-1">
                Bill / Receipt Ref (Optional)
              </label>
              <input
                type="text"
                value={reference}
                onChange={(e) => setReference(e.target.value)}
                placeholder="e.g. INV-2041"
                className="w-full border border-stone-300 rounded-lg px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              className="px-5 py-2.5 rounded-lg bg-[#1C1B1A] text-[#FAF7F2] text-sm font-semibold hover:bg-stone-800"
            >
              Record {mode === 'SALE' ? 'Sale' : 'Return'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}