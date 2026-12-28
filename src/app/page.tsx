'use client';

import Link from 'next/link';
import { useMemo } from 'react';
import { useInventory } from '@/lib/mockStore';

function formatInr(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(amount);
}

function normalizeStoreBucket(rawId: string, name?: string): 'mum' | 'del' | 'vad' | 'other' {
  const hay = `${rawId} ${name ?? ''}`.toLowerCase();
  if (hay.includes('mum') || hay.includes('bombay')) return 'mum';
  if (hay.includes('del') || hay.includes('noida')) return 'del';
  if (hay.includes('vad') || hay.includes('baroda')) return 'vad';
  return 'other';
}

export default function DashboardPage() {
  const {
    currentRole,
    activeStoreId,
    stores,
    variants,
    balances,
    transfers,
    movements,
  } = useInventory();

  const isOwner = currentRole === 'OWNER_ADMIN';
  const lowStockThreshold = 4;

  const variantById = useMemo(() => {
    const map = new Map<string, (typeof variants)[number]>();
    for (const v of variants) map.set(v.id, v);
    return map;
  }, [variants]);

  const storeById = useMemo(() => {
    const map = new Map<string, (typeof stores)[number]>();
    for (const s of stores) map.set(s.id, s);
    return map;
  }, [stores]);

  const summary = useMemo(() => {
    const scopedBalances = isOwner
      ? balances
      : balances.filter((b) => b.storeId === activeStoreId);

    const totalStockUnits = scopedBalances.reduce(
      (sum, b) => sum + (Number(b.availableQty) || 0),
      0
    );

    const totalProductCost = scopedBalances.reduce((sum, b) => {
      const qty = Number(b.availableQty) || 0;
      const mrp = Number(variantById.get(b.variantId)?.mrp) || 0;
      return sum + qty * mrp;
    }, 0);

    const lowStockAlerts = scopedBalances.filter(
      (b) => (Number(b.availableQty) || 0) <= lowStockThreshold
    ).length;

    const pendingChallanApprovals = transfers.filter(
      (t) => t.status === 'PENDING_APPROVAL'
    ).length;

    const skuRecordsCount = isOwner
      ? variants.length
      : new Set(
          scopedBalances
            .filter((b) => (Number(b.availableQty) || 0) > 0)
            .map((b) => b.variantId)
        ).size;

    return {
      totalStockUnits,
      totalProductCost,
      lowStockAlerts,
      pendingChallanApprovals,
      skuRecordsCount,
    };
  }, [balances, transfers, variants, variantById, isOwner, activeStoreId]);

  const storeCards = useMemo(() => {
    const targets: Array<{ bucket: 'mum' | 'del' | 'vad'; fallbackTitle: string }> = [
      { bucket: 'mum', fallbackTitle: 'Mumbai Studio' },
      { bucket: 'del', fallbackTitle: 'Delhi Studio' },
      { bucket: 'vad', fallbackTitle: 'Vadodara Boutique' },
    ];

    return targets.map(({ bucket, fallbackTitle }) => {
      const matchingStores = stores.filter(
        (s) => normalizeStoreBucket(s.id, s.name) === bucket
      );
      const title = matchingStores[0]?.name ?? fallbackTitle;
      const storeIds = new Set(matchingStores.map((s) => s.id));

      const storeBalances = balances.filter(
        (b) =>
          storeIds.has(b.storeId) ||
          normalizeStoreBucket(b.storeId) === bucket
      );

      const units = storeBalances.reduce(
        (sum, b) => sum + (Number(b.availableQty) || 0),
        0
      );
      const productCost = storeBalances.reduce((sum, b) => {
        const qty = Number(b.availableQty) || 0;
        const mrp = Number(variantById.get(b.variantId)?.mrp) || 0;
        return sum + qty * mrp;
      }, 0);
      const lowStock = storeBalances.filter(
        (b) => (Number(b.availableQty) || 0) <= lowStockThreshold
      ).length;
      const skuCount = new Set(storeBalances.map((b) => b.variantId)).size;

      return { bucket, title, units, productCost, lowStock, skuCount };
    });
  }, [stores, balances, variantById]);

  const recentMovements = useMemo(() => {
    const list = Array.isArray(movements) ? movements : [];
    return list.slice(0, 8);
  }, [movements]);

  return (
    <div className="space-y-6">
      {/* Top Header & Actions */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-stone-900">
            Inventory Overview
          </h1>
          <p className="text-sm text-stone-600 mt-0.5">
            All Stores — Mumbai Studio, Delhi Studio, and Vadodara Boutique
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            href="/catalog"
            className="px-4 py-2 rounded-lg bg-[#1C1B1A] text-white text-sm font-semibold hover:bg-stone-800"
          >
            Manage Stock
          </Link>
          <Link
            href="/labels"
            className="px-4 py-2 rounded-lg border border-stone-300 bg-white text-stone-900 text-sm font-semibold hover:bg-stone-50"
          >
            Scan / Print QR
          </Link>
          <Link
            href="/transfers"
            className="px-4 py-2 rounded-lg border border-stone-300 bg-white text-stone-900 text-sm font-semibold hover:bg-stone-50"
          >
            Transfers &amp; Challans
          </Link>
        </div>
      </div>

      {/* 4 KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-stone-200 rounded-xl p-5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-stone-500">
            Total Stock Units
          </p>
          <p className="text-3xl font-bold text-stone-900 mt-2">
            {summary.totalStockUnits.toLocaleString('en-IN')}
          </p>
          <p className="text-xs text-stone-500 mt-2">
            {summary.skuRecordsCount} SKU records
          </p>
        </div>

        <div className="bg-white border border-stone-200 rounded-xl p-5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-stone-500">
            Total Product Cost
          </p>
          <p className="text-3xl font-bold text-stone-900 mt-2">
            {formatInr(summary.totalProductCost)}
          </p>
          <p className="text-xs text-stone-500 mt-2">
            Combined inventory valuation
          </p>
        </div>

        <div className="bg-white border border-stone-200 rounded-xl p-5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-stone-500">
            Low Stock Alerts
          </p>
          <p className="text-3xl font-bold text-amber-700 mt-2">
            {summary.lowStockAlerts}
          </p>
          <p className="text-xs text-stone-500 mt-2">
            At or below reorder level
          </p>
        </div>

        <div className="bg-white border border-stone-200 rounded-xl p-5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-stone-500">
            Pending Challan Approvals
          </p>
          <p className="text-3xl font-bold text-stone-900 mt-2">
            {summary.pendingChallanApprovals}
          </p>
          <p className="text-xs text-stone-500 mt-2">
            Awaiting manager or owner sign-off
          </p>
        </div>
      </div>

      {/* Store Breakdown Row */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {storeCards.map((card) => (
          <div
            key={card.bucket}
            className="bg-white border border-stone-200 rounded-xl p-5 space-y-3"
          >
            <h2 className="text-base font-semibold text-stone-900">
              {card.title}
            </h2>
            <div>
              <p className="text-2xl font-bold text-stone-900">
                {card.units.toLocaleString('en-IN')} units
              </p>
              <p className="text-xs text-stone-500 mt-1">
                {card.skuCount} SKUs • {card.lowStock} low stock
              </p>
            </div>
            <p className="text-sm font-semibold text-stone-800 pt-1">
              Product Cost: {formatInr(card.productCost)}
            </p>
          </div>
        ))}
      </div>

      {/* Recent Stock Movements */}
      <div className="bg-white border border-stone-200 rounded-xl p-5 space-y-4">
        <div className="flex items-center justify-between gap-4">
          <h2 className="text-base font-semibold text-stone-900">
            Recent Stock Movements
          </h2>
          <Link
            href="/audit"
            className="text-xs font-medium text-stone-700 underline hover:text-stone-900"
          >
            View full audit log
          </Link>
        </div>

        {recentMovements.length === 0 ? (
          <p className="text-xs text-stone-500 py-2">
            No stock movements recorded yet.
          </p>
        ) : (
          <div className="divide-y divide-stone-100 text-xs">
            {recentMovements.map((m, idx) => {
              const variant = variantById.get(m.variantId);
              const storeName =
                storeById.get(m.storeId)?.name ?? m.storeId;
              const delta = Number(m.deltaQty) || 0;
              const sign = delta >= 0 ? `+${delta}` : `${delta}`;
              const afterQty =
                typeof m.afterQty === 'number' ? m.afterQty : null;
              const beforeQty =
                afterQty !== null ? afterQty - delta : null;

              return (
                <div
                  key={m.id ?? `${m.variantId}-${idx}`}
                  className="py-3 flex flex-wrap items-center justify-between gap-3"
                >
                  <p className="text-stone-800">
                    <span className="font-mono font-bold text-stone-900">
                      {variant?.sku ?? m.variantId}
                    </span>{' '}
                    <span className="text-stone-500">({storeName})</span>{' '}
                    <span className="text-stone-400">—</span>{' '}
                    <span className="font-mono font-semibold text-stone-900">
                      {m.movementType}
                    </span>
                  </p>

                  <span className="font-mono text-stone-700">
                    {sign}
                    {beforeQty !== null && afterQty !== null
                      ? ` (${beforeQty} → ${afterQty})`
                      : ''}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}