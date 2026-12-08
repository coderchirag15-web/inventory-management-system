'use client';

import { useInventory } from '@/lib/mockStore';

export default function AuditLogPage() {
  const { movements, stores, variants } = useInventory();

  const getStoreName = (id: string) => stores.find((s) => s.id === id)?.name ?? id;
  const getSku = (id: string) => variants.find((v) => v.id === id)?.sku ?? id;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-stone-900">Stock Movement Audit Trail</h1>
        <p className="text-sm text-stone-600">
          Every opening entry, sale, return, and inter-store stock change recorded in one log.
        </p>
      </div>

      <div className="bg-white border border-stone-200 rounded-xl overflow-x-auto">
        <table className="w-full text-left border-collapse text-sm">
          <thead>
            <tr className="bg-[#FAF7F2] border-b border-stone-200 text-xs uppercase tracking-wider text-stone-600">
              <th className="py-3 px-4">Time</th>
              <th className="py-3 px-4">Type</th>
              <th className="py-3 px-4">Store</th>
              <th className="py-3 px-4">SKU</th>
              <th className="py-3 px-4 text-right">Change</th>
              <th className="py-3 px-4">Reference</th>
              <th className="py-3 px-4">Role</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {movements.map((m) => (
              <tr key={m.id} className="hover:bg-stone-50/70">
                <td className="py-3 px-4 text-xs text-stone-500 whitespace-nowrap">{m.createdAt}</td>
                <td className="py-3 px-4">
                  <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-stone-100 text-stone-800">
                    {m.type}
                  </span>
                </td>
                <td className="py-3 px-4 font-medium text-stone-900">{getStoreName(m.storeId)}</td>
                <td className="py-3 px-4 font-mono text-xs font-semibold">{getSku(m.variantId)}</td>
                <td
                  className={`py-3 px-4 text-right font-bold ${
                    m.deltaQty >= 0 ? 'text-emerald-700' : 'text-red-700'
                  }`}
                >
                  {m.deltaQty > 0 ? `+${m.deltaQty}` : m.deltaQty}
                </td>
                <td className="py-3 px-4 text-xs text-stone-600">{m.reference}</td>
                <td className="py-3 px-4 text-xs text-stone-500">{m.actorRole}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}