'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ClipboardList, RefreshCw } from 'lucide-react';
import { useInventory } from '@/lib/mockStore';

interface AuditRow {
  id: string;
  tsMs: number;
  timestampLabel: string;
  sku: string;
  styleName: string;
  photoUrl?: string;
  storeId: string;
  storeLabel: string;
  action: 'STOCK_ADJUSTED' | 'TRANSFER_RECEIVED' | 'TRANSFER_DISPATCHED';
  delta: number;
  stockAfter: number;
  reason: string;
  rawType: string;
}

function normalizeStoreId(raw?: string | null): string {
  const s = (raw || '').trim().toLowerCase();
  if (!s) return 'store-vad';
  if (s === 'store-mum' || s.includes('mum') || s.includes('hyd')) return 'store-mum';
  if (s === 'store-del' || s.includes('del')) return 'store-del';
  if (s === 'store-vad' || s.includes('vad') || s.includes('baroda')) return 'store-vad';
  return s;
}

function formatAuditTimestamp(raw?: string): { tsMs: number; label: string } {
  if (!raw) return { tsMs: 0, label: '—' };
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) {
    return { tsMs: 0, label: raw };
  }
  const dd = String(parsed.getDate()).padStart(2, '0');
  const mm = String(parsed.getMonth() + 1).padStart(2, '0');
  const yyyy = parsed.getFullYear();
  let hours = parsed.getHours();
  const ampm = hours >= 12 ? 'pm' : 'am';
  hours = hours % 12 || 12;
  const min = String(parsed.getMinutes()).padStart(2, '0');
  const sec = String(parsed.getSeconds()).padStart(2, '0');
  return {
    tsMs: parsed.getTime(),
    label: `${dd}/${mm}/${yyyy}, ${hours}:${min}:${sec} ${ampm}`,
  };
}

function formatStoreDisplay(storeId: string, stores: { id: string; name: string }[]): string {
  const norm = normalizeStoreId(storeId);
  const match = stores.find((s) => normalizeStoreId(s.id) === norm);
  if (match?.name) return match.name;
  if (norm === 'store-mum') return 'Hyderabad Store';
  if (norm === 'store-del') return 'Vadodara Store';
  return 'Vadodara Boutique';
}

function mapActionBadge(rawType: string): AuditRow['action'] {
  const t = (rawType || '').toUpperCase();
  if (t.includes('RECEIVED') || t === 'TRANSFER_IN') return 'TRANSFER_RECEIVED';
  if (t.includes('DISPATCH') || t === 'TRANSFER_OUT' || t === 'TRANSFER') return 'TRANSFER_DISPATCHED';
  return 'STOCK_ADJUSTED';
}

function buildReason(rawType: string, delta: number, rawRef?: string): string {
  const ref = (rawRef || '').trim();
  const t = (rawType || '').toUpperCase();
  if (t === 'SALE' || t === 'COUNTER_SALE') {
    const modeMatch = ref.match(/\[(UPI|CARD|CASH)\]/i);
    const mode = modeMatch ? modeMatch[1].toUpperCase() : 'UPI';
    const cleanRef = ref.replace(/\s*•?\s*\[(UPI|CARD|CASH)\]/i, '').trim();
    return cleanRef && cleanRef !== 'COUNTER_SALE'
      ? `COUNTER_SALE • [${mode}] • ${cleanRef}`
      : `COUNTER_SALE • [${mode}]`;
  }
  if (t === 'RETURN' || t === 'CUSTOMER_RETURN') {
    const modeMatch = ref.match(/\[(UPI|CARD|CASH)\]/i);
    const mode = modeMatch ? modeMatch[1].toUpperCase() : 'UPI';
    const cleanRef = ref.replace(/\s*•?\s*\[(UPI|CARD|CASH)\]/i, '').trim();
    return cleanRef && cleanRef !== 'CUSTOMER_RETURN'
      ? `CUSTOMER_RETURN • [${mode}] • ${cleanRef}`
      : `CUSTOMER_RETURN • [${mode}]`;
  }
  if (ref) return ref;
  return delta >= 0 ? 'STOCK_RESTOCKED' : 'STOCK_DEDUCTED';
}

export default function StockAuditLogPage() {
  const { stores, variants, balances, movements, refreshFromBackend } = useInventory();

  const [skuFilter, setSkuFilter] = useState('');
  const [storeFilter, setStoreFilter] = useState('ALL');
  const [movementFilter, setMovementFilter] = useState('ALL');
  const [photoMap, setPhotoMap] = useState<Record<string, string>>({});
  const [refreshing, setRefreshing] = useState(false);

  const loadPhotos = useCallback(async () => {
    try {
      const res = await fetch('/api/upload-photo', { cache: 'no-store' });
      if (!res.ok) return;
      const data = (await res.json()) as { photos?: Record<string, string> };
      const next: Record<string, string> = {};
      for (const [k, v] of Object.entries(data.photos ?? {})) {
        if (v) next[k.trim().toUpperCase()] = v;
      }
      setPhotoMap(next);
    } catch {
      // Ignore transient photo fetch errors
    }
  }, []);

  useEffect(() => {
    void loadPhotos();
  }, [loadPhotos]);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await Promise.all([refreshFromBackend(), loadPhotos()]);
    } finally {
      setRefreshing(false);
    }
  };

  const variantById = useMemo(() => {
    const map = new Map<string, (typeof variants)[number]>();
    for (const v of variants) map.set(v.id, v);
    return map;
  }, [variants]);

  const variantBySku = useMemo(() => {
    const map = new Map<string, (typeof variants)[number]>();
    for (const v of variants) {
      if (v.sku) map.set(v.sku.trim().toUpperCase(), v);
    }
    return map;
  }, [variants]);

  const balanceMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const b of balances) {
      map.set(`${normalizeStoreId(b.storeId)}::${b.variantId}`, Math.max(0, Number(b.availableQty) || 0));
    }
    return map;
  }, [balances]);

  const storeOptions = useMemo(() => {
    if (stores.length > 0) return stores;
    return [
      { id: 'store-mum', name: 'Hyderabad Store', city: 'Hyderabad' },
      { id: 'store-del', name: 'Vadodara Store', city: 'Vadodara' },
      { id: 'store-vad', name: 'Vadodara Boutique', city: 'Vadodara' },
    ];
  }, [stores]);

  const rows = useMemo<AuditRow[]>(() => {
    const seen = new Set<string>();
    const list: AuditRow[] = [];

    for (const m of movements || []) {
      const storeId = normalizeStoreId(m.storeId);
      const variant =
        variantById.get(m.variantId) ??
        variantBySku.get(String(m.reference || '').trim().toUpperCase());
      const sku = (variant?.sku || m.variantId || 'SKU').toUpperCase();
      const styleName = variant?.styleName || sku;
      const delta = Number(m.deltaQty) || 0;
      const rawType = String(m.type || 'ADJUSTMENT');
      const reason = buildReason(rawType, delta, m.reference);
      const { tsMs, label } = formatAuditTimestamp(m.createdAt);

      const dedupeKey = `${storeId}|${sku}|${rawType}|${delta}|${reason}|${m.createdAt}`;
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);

      const stockAfter =
        balanceMap.get(`${storeId}::${variant?.id ?? m.variantId}`) ?? 0;

      list.push({
        id: m.id,
        tsMs,
        timestampLabel: label,
        sku,
        styleName,
        photoUrl: photoMap[sku] || variant?.photoUrl,
        storeId,
        storeLabel: formatStoreDisplay(storeId, storeOptions),
        action: mapActionBadge(rawType),
        delta,
        stockAfter,
        reason,
        rawType,
      });
    }

    return list.sort((a, b) => b.tsMs - a.tsMs);
  }, [movements, variantById, variantBySku, balanceMap, photoMap, storeOptions]);

  const filteredRows = useMemo(() => {
    const q = skuFilter.trim().toLowerCase();
    return rows.filter((r) => {
      if (storeFilter !== 'ALL' && normalizeStoreId(r.storeId) !== normalizeStoreId(storeFilter)) {
        return false;
      }
      if (movementFilter !== 'ALL') {
        const typeUpper = r.rawType.toUpperCase();
        const reasonUpper = r.reason.toUpperCase();
        if (movementFilter === 'SALE' && !typeUpper.includes('SALE') && !reasonUpper.includes('COUNTER_SALE')) {
          return false;
        }
        if (movementFilter === 'RETURN' && !typeUpper.includes('RETURN') && !reasonUpper.includes('CUSTOMER_RETURN')) {
          return false;
        }
        if (movementFilter === 'TRANSFER_RECEIVED' && r.action !== 'TRANSFER_RECEIVED') {
          return false;
        }
        if (movementFilter === 'TRANSFER_DISPATCHED' && r.action !== 'TRANSFER_DISPATCHED') {
          return false;
        }
        if (movementFilter === 'ADJUSTMENT' && r.action !== 'STOCK_ADJUSTED') {
          return false;
        }
      }
      if (!q) return true;
      return (
        r.sku.toLowerCase().includes(q) ||
        r.styleName.toLowerCase().includes(q) ||
        r.reason.toLowerCase().includes(q)
      );
    });
  }, [rows, skuFilter, storeFilter, movementFilter]);

  return (
    <div className="space-y-5 bg-[#FAF7F2] min-h-screen p-1">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-stone-900">Stock Audit Log</h1>
          <p className="text-sm text-stone-600">
            Track every catalog creation, manual adjustment, counter sale, and customer return across stores.
          </p>
        </div>

        <button
          type="button"
          disabled={refreshing}
          onClick={() => void handleRefresh()}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-stone-300 bg-white text-xs font-semibold text-stone-800 hover:bg-stone-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
          Refresh Logs
        </button>
      </div>

      <section className="bg-white border border-stone-200 rounded-2xl p-5">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-stone-800">Filter by SKU</label>
            <input
              type="text"
              value={skuFilter}
              onChange={(e) => setSkuFilter(e.target.value)}
              placeholder="Search SKU (e.g. AK-GAL-001)"
              className="w-full px-3.5 py-2.5 rounded-lg border border-stone-300 text-xs text-stone-900 focus:outline-none focus:border-stone-500"
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-stone-800">Store Branch</label>
            <select
              value={storeFilter}
              onChange={(e) => setStoreFilter(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-lg border border-stone-300 bg-white text-xs font-medium text-stone-900"
            >
              <option value="ALL">All Stores</option>
              {storeOptions.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-stone-800">Movement Type</label>
            <select
              value={movementFilter}
              onChange={(e) => setMovementFilter(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-lg border border-stone-300 bg-white text-xs font-medium text-stone-900"
            >
              <option value="ALL">All Movements</option>
              <option value="SALE">Counter Sale</option>
              <option value="RETURN">Customer Return</option>
              <option value="TRANSFER_RECEIVED">Transfer Received</option>
              <option value="TRANSFER_DISPATCHED">Transfer Dispatched</option>
              <option value="ADJUSTMENT">Stock Adjusted</option>
            </select>
          </div>
        </div>
      </section>

      <section className="bg-white border border-stone-200 rounded-2xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-stone-200 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-stone-700">
          <ClipboardList className="w-4 h-4 text-[#9A7838]" />
          Recorded Movements ({filteredRows.length})
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-stone-200 text-stone-500 uppercase text-[11px] tracking-wider font-semibold">
                <th className="py-3 px-4">Timestamp</th>
                <th className="py-3 px-4">SKU</th>
                <th className="py-3 px-4">Store</th>
                <th className="py-3 px-4">Action</th>
                <th className="py-3 px-4">Delta</th>
                <th className="py-3 px-4">Stock After</th>
                <th className="py-3 px-4">Reason</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {filteredRows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 px-4 text-center text-stone-500">
                    No recorded movements match your filters.
                  </td>
                </tr>
              ) : (
                filteredRows.map((row) => (
                  <tr key={row.id} className="hover:bg-stone-50/70 align-middle">
                    <td className="py-3.5 px-4 text-stone-600 whitespace-nowrap max-w-[140px]">
                      {row.timestampLabel}
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="flex items-center gap-3">
                        {row.photoUrl ? (
                          <img
                            src={row.photoUrl}
                            alt={row.styleName}
                            className="w-11 h-12 rounded object-cover border border-stone-200 shrink-0 bg-[#FAF7F2]"
                          />
                        ) : (
                          <div className="w-11 h-12 rounded border border-stone-200 bg-[#FAF7F2] shrink-0" />
                        )}
                        <span className="font-mono font-bold text-stone-900 uppercase">
                          {row.sku}
                        </span>
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-stone-700 font-medium whitespace-nowrap">
                      {row.storeLabel}
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <span className="inline-flex px-2.5 py-1 rounded-md border border-stone-200 bg-stone-50 font-mono text-[11px] font-semibold text-stone-800">
                        {row.action}
                      </span>
                    </td>
                    <td
                      className={`py-3.5 px-4 font-mono font-semibold whitespace-nowrap ${
                        row.delta >= 0 ? 'text-emerald-700' : 'text-rose-700'
                      }`}
                    >
                      {row.delta >= 0 ? `+${row.delta}` : row.delta}
                    </td>
                    <td className="py-3.5 px-4 font-mono font-bold text-stone-900 whitespace-nowrap">
                      {row.stockAfter}
                    </td>
                    <td className="py-3.5 px-4 text-stone-700">{row.reason}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}