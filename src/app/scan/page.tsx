'use client';

import { useState } from 'react';
import { QrScannerBox } from '@/components/QrScannerBox';
import { useInventory } from '@/lib/mockStore';
import { Variant } from '@/lib/types';

export default function ScanLookupPage() {
  const { variants, balances, stores } = useInventory();
  const [matched, setMatched] = useState<Variant | null>(null);
  const [notFoundSku, setNotFoundSku] = useState<string | null>(null);

  const handleScan = (rawSku: string) => {
    const sku = rawSku.trim().toUpperCase();
    const found = variants.find((v) => v.sku.toUpperCase() === sku);
    if (found) {
      setMatched(found);
      setNotFoundSku(null);
    } else {
      setMatched(null);
      setNotFoundSku(sku);
    }
  };

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="text-2xl font-semibold text-stone-900">QR Scanner & Stock Lookup</h1>
        <p className="text-sm text-stone-600">
          Scan a garment tag to check availability across all Amrin Khan stores immediately.
        </p>
      </div>

      <QrScannerBox onScan={handleScan} />

      {notFoundSku && (
        <div className="bg-amber-50 border border-amber-200 text-amber-900 rounded-xl p-4 text-sm">
          No garment variant found for SKU <span className="font-mono font-bold">{notFoundSku}</span>.
        </div>
      )}

      {matched && (
        <div className="bg-white border border-stone-200 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-stone-100 pb-4">
            <div>
              <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-[#FAF7F2] border border-stone-200">
                {matched.sku}
              </span>
              <h2 className="text-lg font-semibold text-stone-900 mt-1.5">{matched.styleName}</h2>
              <p className="text-xs text-stone-600">
                {matched.category} • {matched.color} • Size {matched.size} • HSN {matched.hsnCode} ({matched.gstPercent}% GST)
              </p>
            </div>
            <p className="text-lg font-bold text-stone-900">
              ₹{matched.mrp.toLocaleString('en-IN')}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {stores.map((store) => {
              const bal = balances.find(
                (b) => b.storeId === store.id && b.variantId === matched.id
              );
              return (
                <div
                  key={store.id}
                  className="border border-stone-200 rounded-lg p-3.5 bg-[#FAF7F2]/60"
                >
                  <p className="text-xs font-semibold text-stone-600">{store.name}</p>
                  <p className="text-2xl font-bold text-stone-900 mt-1">
                    {bal?.availableQty ?? 0}{' '}
                    <span className="text-xs font-normal text-stone-500">available</span>
                  </p>
                  {(bal?.inTransitQty ?? 0) > 0 && (
                    <p className="text-xs font-semibold text-amber-800 mt-1">
                      {bal?.inTransitQty} in transit
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}