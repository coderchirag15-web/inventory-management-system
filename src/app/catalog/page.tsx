'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { Search, Upload } from 'lucide-react';
import { useInventory } from '@/lib/mockStore';

export default function CatalogStockPage() {
  const { variants, balances, stores, currentRole } = useInventory();
  const [query, setQuery] = useState('');

  const filteredVariants = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return variants;
    return variants.filter(
      (v) =>
        v.sku.toLowerCase().includes(q) ||
        v.styleName.toLowerCase().includes(q) ||
        v.color.toLowerCase().includes(q) ||
        v.size.toLowerCase().includes(q)
    );
  }, [query, variants]);

  const getStoreQty = (storeId: string, variantId: string) =>
    balances.find((b) => b.storeId === storeId && b.variantId === variantId)?.availableQty ?? 0;

  const getTransitQty = (variantId: string) =>
    balances
      .filter((b) => b.variantId === variantId)
      .reduce((sum, b) => sum + b.inTransitQty, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-stone-900">Store Stock Matrix</h1>
          <p className="text-sm text-stone-600">
            Live variant stock across stores—no manual register lookup needed.
          </p>
        </div>

        {currentRole === 'OWNER_ADMIN' && (
          <Link
            href="/catalog/import"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#1C1B1A] text-[#FAF7F2] text-sm font-medium hover:bg-stone-800 transition"
          >
            <Upload className="w-4 h-4 text-[#D4AF37]" />
            Bulk CSV Import
          </Link>
        )}
      </div>

      <div className="relative max-w-md">
        <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search SKU, style, color, or size..."
          className="w-full pl-9 pr-4 py-2 rounded-lg border border-stone-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#B69352]"
        />
      </div>

      <div className="bg-white border border-stone-200 rounded-xl overflow-x-auto">
        <table className="w-full text-left border-collapse text-sm">
          <thead>
            <tr className="bg-[#FAF7F2] border-b border-stone-200 text-xs uppercase tracking-wider text-stone-600">
              <th className="py-3 px-4">SKU</th>
              <th className="py-3 px-4">Style</th>
              <th className="py-3 px-4">Color</th>
              <th className="py-3 px-4">Size</th>
              <th className="py-3 px-4">MRP (₹)</th>
              {stores.map((s) => (
                <th key={s.id} className="py-3 px-4 text-right">
                  {s.name}
                </th>
              ))}
              <th className="py-3 px-4 text-right">In Transit</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {filteredVariants.map((v) => {
              const transit = getTransitQty(v.id);
              return (
                <tr key={v.id} className="hover:bg-stone-50/70">
                  <td className="py-3 px-4 font-mono text-xs font-semibold text-stone-900">
                    {v.sku}
                  </td>
                  <td className="py-3 px-4 font-medium text-stone-900">{v.styleName}</td>
                  <td className="py-3 px-4 text-stone-600">{v.color}</td>
                  <td className="py-3 px-4 text-stone-700">{v.size}</td>
                  <td className="py-3 px-4 text-stone-800">₹{v.mrp.toLocaleString('en-IN')}</td>
                  {stores.map((s) => (
                    <td key={s.id} className="py-3 px-4 text-right font-semibold text-stone-900">
                      {getStoreQty(s.id, v.id)}
                    </td>
                  ))}
                  <td className="py-3 px-4 text-right">
                    <span
                      className={`inline-block px-2 py-0.5 rounded-full text-xs font-semibold ${
                        transit > 0 ? 'bg-amber-100 text-amber-900' : 'text-stone-400'
                      }`}
                    >
                      {transit}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}