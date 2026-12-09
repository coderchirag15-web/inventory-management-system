'use client';

import Link from 'next/link';
import { ArrowLeftRight, Boxes, ScanLine, Truck } from 'lucide-react';
import { useInventory } from '@/lib/mockstore';

export default function DashboardPage() {
  const { balances, transfers, stores, variants, activeStoreId } = useInventory();

  const totalAvailable = balances.reduce((sum, b) => sum + b.availableQty, 0);
  const totalInTransit = balances.reduce((sum, b) => sum + b.inTransitQty, 0);
  const lowStockCount = balances.filter((b) => b.availableQty <= 4).length;
  const activeStore = stores.find((s) => s.id === activeStoreId);

  const kpis = [
    {
      label: 'Total Available Stock',
      value: totalAvailable,
      sub: 'Across all Indian stores',
      icon: Boxes,
    },
    {
      label: 'Units In Transit',
      value: totalInTransit,
      sub: `${transfers.filter((t) => t.status === 'IN_TRANSIT').length} active challans`,
      icon: Truck,
    },
    {
      label: 'Low Stock Alerts',
      value: lowStockCount,
      sub: 'Store variants with ≤ 4 units',
      icon: ArrowLeftRight,
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-stone-900">Inventory Overview</h1>
          <p className="text-sm text-stone-600">
            Active branch context: <span className="font-medium text-stone-900">{activeStore?.name}</span> •{' '}
            {variants.length} active SKUs
          </p>
        </div>

        <div className="flex items-center gap-3">
          <Link
            href="/scan"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#1C1B1A] text-[#FAF7F2] text-sm font-medium hover:bg-stone-800 transition"
          >
            <ScanLine className="w-4 h-4 text-[#D4AF37]" />
            Open QR Scanner
          </Link>
          <Link
            href="/transfers/new"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#B69352] text-[#1C1B1A] text-sm font-semibold hover:opacity-95 transition"
          >
            Dispatch Transfer
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {kpis.map((kpi) => {
          const Icon = kpi.icon;
          return (
            <div
              key={kpi.label}
              className="bg-white border border-stone-200 rounded-xl p-5 flex items-start justify-between"
            >
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-stone-500">
                  {kpi.label}
                </p>
                <p className="text-3xl font-bold text-stone-900 mt-1">{kpi.value}</p>
                <p className="text-xs text-stone-500 mt-1">{kpi.sub}</p>
              </div>
              <div className="p-2.5 rounded-lg bg-[#FAF7F2] border border-stone-200">
                <Icon className="w-5 h-5 text-[#9A7838]" />
              </div>
            </div>
          );
        })}
      </div>

      <div className="bg-white border border-stone-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-stone-200 flex items-center justify-between">
          <h2 className="font-semibold text-stone-900">Inter-Store Transfer Challans</h2>
          <Link href="/transfers" className="text-sm text-[#9A7838] font-medium hover:underline">
            View all →
          </Link>
        </div>
        <div className="divide-y divide-stone-100">
          {transfers.map((tr) => {
            const from = stores.find((s) => s.id === tr.fromStoreId)?.name;
            const to = stores.find((s) => s.id === tr.toStoreId)?.name;
            return (
              <div key={tr.id} className="px-5 py-3.5 flex items-center justify-between text-sm">
                <div>
                  <span className="font-semibold text-stone-900">#{tr.challanNo}</span>
                  <span className="text-stone-600 ml-2">
                    {from} → {to}
                  </span>
                </div>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                    tr.status === 'IN_TRANSIT'
                      ? 'bg-amber-100 text-amber-900'
                      : 'bg-emerald-100 text-emerald-900'
                  }`}
                >
                  {tr.status}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}