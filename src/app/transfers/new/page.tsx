'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Send, Trash2 } from 'lucide-react';
import { QrScannerBox } from '@/components/QrScannerBox';
import { useInventory } from '@/lib/mockStore';

interface DraftLine {
  variantId: string;
  qty: number;
}

export default function NewTransferPage() {
  const router = useRouter();
  const { stores, variants, balances, activeStoreId, dispatchTransfer } = useInventory();

  const [fromStoreId, setFromStoreId] = useState(activeStoreId);
  const [toStoreId, setToStoreId] = useState(
    stores.find((s) => s.id !== activeStoreId)?.id ?? 'store-del'
  );
  const [carrier, setCarrier] = useState('Blue Dart Express');
  const [lines, setLines] = useState<DraftLine[]>([]);
  const [error, setError] = useState('');

  const getAvailable = (variantId: string) =>
    balances.find((b) => b.storeId === fromStoreId && b.variantId === variantId)?.availableQty ?? 0;

  const handleScanSku = (rawSku: string) => {
    setError('');
    const sku = rawSku.trim().toUpperCase();
    const variant = variants.find((v) => v.sku.toUpperCase() === sku);
    if (!variant) {
      setError(`Unknown SKU: ${sku}`);
      return;
    }

    const maxAvail = getAvailable(variant.id);
    if (maxAvail <= 0) {
      setError(`${variant.sku} has 0 available units at the selected source store.`);
      return;
    }

    setLines((prev) => {
      const existing = prev.find((l) => l.variantId === variant.id);
      if (existing) {
        if (existing.qty >= maxAvail) {
          setError(`Cannot exceed ${maxAvail} available units for ${variant.sku}.`);
          return prev;
        }
        return prev.map((l) =>
          l.variantId === variant.id ? { ...l, qty: l.qty + 1 } : l
        );
      }
      return [...prev, { variantId: variant.id, qty: 1 }];
    });
  };

  const updateQty = (variantId: string, nextQty: number) => {
    const maxAvail = getAvailable(variantId);
    const clamped = Math.max(1, Math.min(maxAvail, nextQty));
    setLines((prev) =>
      prev.map((l) => (l.variantId === variantId ? { ...l, qty: clamped } : l))
    );
  };

  const removeLine = (variantId: string) => {
    setLines((prev) => prev.filter((l) => l.variantId !== variantId));
  };

  const handleDispatch = (e: React.FormEvent) => {
    e.preventDefault();
    if (fromStoreId === toStoreId) {
      setError('Source and destination stores must be different.');
      return;
    }
    if (lines.length === 0) {
      setError('Scan or add at least one garment before dispatching.');
      return;
    }

    dispatchTransfer(fromStoreId, toStoreId, carrier, lines);
    router.push('/transfers');
  };

  return (
    <form onSubmit={handleDispatch} className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-2xl font-semibold text-stone-900">Create Dispatch Challan</h1>
        <p className="text-sm text-stone-600">
          Deducts available stock from the sending store and moves items into In Transit.
        </p>
      </div>

      <div className="bg-white border border-stone-200 rounded-xl p-5 grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div>
          <label className="block text-xs font-semibold uppercase text-stone-500 mb-1">
            From Store (Dispatches)
          </label>
          <select
            value={fromStoreId}
            onChange={(e) => {
              setFromStoreId(e.target.value);
              setLines([]);
            }}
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
            To Store (Receives)
          </label>
          <select
            value={toStoreId}
            onChange={(e) => setToStoreId(e.target.value)}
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
            Courier / Transport
          </label>
          <input
            type="text"
            value={carrier}
            onChange={(e) => setCarrier(e.target.value)}
            className="w-full border border-stone-300 rounded-lg px-3 py-2 text-sm"
          />
        </div>
      </div>

      <QrScannerBox onScan={handleScanSku} />

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-800 rounded-xl p-3.5 text-sm">
          {error}
        </div>
      )}

      <div className="bg-white border border-stone-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 bg-[#FAF7F2] border-b border-stone-200 text-sm font-semibold text-stone-800">
          Packed Items ({lines.length})
        </div>

        {lines.length === 0 ? (
          <p className="p-6 text-sm text-stone-500">
            No items added yet. Scan or click a test SKU above to pack this challan.
          </p>
        ) : (
          <div className="divide-y divide-stone-100">
            {lines.map((line) => {
              const v = variants.find((vr) => vr.id === line.variantId);
              const avail = getAvailable(line.variantId);
              return (
                <div
                  key={line.variantId}
                  className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-4 text-sm"
                >
                  <div>
                    <p className="font-mono font-bold text-xs text-stone-900">{v?.sku}</p>
                    <p className="font-medium text-stone-800">
                      {v?.styleName} • {v?.color} ({v?.size})
                    </p>
                    <p className="text-xs text-stone-500">Available at source: {avail}</p>
                  </div>

                  <div className="flex items-center gap-3">
                    <input
                      type="number"
                      min={1}
                      max={avail}
                      value={line.qty}
                      onChange={(e) => updateQty(line.variantId, Number(e.target.value))}
                      className="w-20 border border-stone-300 rounded-lg px-2.5 py-1.5 text-sm text-right font-semibold"
                    />
                    <button
                      type="button"
                      onClick={() => removeLine(line.variantId)}
                      className="p-1.5 text-stone-400 hover:text-red-600"
                      aria-label="Remove item"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="flex justify-end">
        <button
          type="submit"
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#1C1B1A] text-[#FAF7F2] text-sm font-semibold hover:bg-stone-800"
        >
          <Send className="w-4 h-4 text-[#D4AF37]" />
          Dispatch Parcel (Set In Transit)
        </button>
      </div>
    </form>
  );
}