'use client';

import Link from 'next/link';
import { useInventory } from '@/lib/mockStore';

const LOW_STOCK_THRESHOLD = 2;

export function LowStockAlerts() {
  const { balances, stores, variants } = useInventory();

  const lowStockRows = balances
    .filter((b) => b.availableQty <= LOW_STOCK_THRESHOLD)
    .map((b) => {
      const store = stores.find((s) => s.id === b.storeId);
      const variant = variants.find((v) => v.id === b.variantId);
      const surplusSource = balances.find(
        (other) =>
          other.variantId === b.variantId &&
          other.storeId !== b.storeId &&
          other.availableQty >= 4
      );
      const sourceStore = surplusSource
        ? stores.find((s) => s.id === surplusSource.storeId)
        : undefined;

      return {
        key: `${b.storeId}-${b.variantId}`,
        storeId: b.storeId,
        storeName: store?.name ?? b.storeId,
        sku: variant?.sku ?? b.variantId,
        styleName: variant?.styleName ?? 'Garment',
        size: variant?.size ?? '',
        availableQty: b.availableQty,
        inTransitQty: b.inTransitQty,
        suggestedFrom: sourceStore?.name,
      };
    })
    .sort((a, b) => a.availableQty - b.availableQty);

  return (
    <section className="rounded-xl border border-stone-200 bg-white p-5">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-base font-semibold text-stone-900">
            Low-Stock Reorder Alerts
          </h2>
          <p className="text-xs text-stone-500">
            Store SKUs at or below {LOW_STOCK_THRESHOLD} available pieces
          </p>
        </div>
        <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-medium text-amber-800">
          {lowStockRows.length} alerts
        </span>
      </div>

      {lowStockRows.length === 0 ? (
        <p className="mt-4 text-sm text-stone-500">
          All stores have healthy stock levels above {LOW_STOCK_THRESHOLD} units.
        </p>
      ) : (
        <div className="mt-4 divide-y divide-stone-100">
          {lowStockRows.slice(0, 8).map((row) => (
            <div
              key={row.key}
              className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm"
            >
              <div>
                <p className="font-medium text-stone-900">
                  {row.styleName} ({row.size}) •{' '}
                  <span className="font-mono text-xs text-stone-600">{row.sku}</span>
                </p>
                <p className="text-xs text-stone-500">
                  {row.storeName}:{' '}
                  <span className="font-semibold text-rose-600">
                    {row.availableQty} left
                  </span>
                  {row.inTransitQty > 0 ? ` (${row.inTransitQty} in transit)` : ''}
                  {row.suggestedFrom ? ` • Can pull from ${row.suggestedFrom}` : ''}
                </p>
              </div>
              <Link
                href="/transfers/new"
                className="rounded-lg border border-stone-300 px-3 py-1 text-xs font-medium text-stone-800 hover:bg-stone-50"
              >
                Restock Transfer
              </Link>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}