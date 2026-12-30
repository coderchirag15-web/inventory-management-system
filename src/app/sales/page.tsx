'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { RefreshCw, RotateCcw, ShoppingBag } from 'lucide-react';
import { useInventory, notifyTransferToast } from '@/lib/mockStore';

type Mode = 'SALE' | 'RETURN';
type PaymentMode = 'UPI' | 'CARD' | 'CASH';

interface SalesMovementRow {
  id: string;
  createdAt: string;
  type: Mode;
  storeId: string;
  sku: string;
  styleName: string;
  photoUrl?: string;
  qty: number;
  stockBefore: number;
  stockAfter: number;
  paymentMode: PaymentMode;
  amount: number;
  reference: string;
}

const STORAGE_KEY = 'ak_sales_movements_v1';

function formatInr(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(amount);
}

function normalizeStoreId(raw?: string | null): string {
  const s = (raw || '').trim().toLowerCase();
  if (!s) return 'store-vad';
  if (s === 'store-mum' || s.includes('mum') || s.includes('hyd')) return 'store-mum';
  if (s === 'store-del' || s.includes('del')) return 'store-del';
  if (s === 'store-vad' || s.includes('vad') || s.includes('baroda')) return 'store-vad';
  return s;
}

function readPersistedRows(storeId: string): SalesMovementRow[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as SalesMovementRow[];
    if (!Array.isArray(parsed)) return [];
    const target = normalizeStoreId(storeId);
    return parsed.filter((r) => normalizeStoreId(r.storeId) === target);
  } catch {
    return [];
  }
}

function writePersistedRow(row: SalesMovementRow) {
  if (typeof window === 'undefined') return;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    const existing = raw ? (JSON.parse(raw) as SalesMovementRow[]) : [];
    const next = [row, ...existing].slice(0, 200);
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
}

export default function SalesPage() {
  const {
    currentRole,
    setCurrentRole,
    activeStoreId,
    setActiveStoreId,
    stores,
    variants,
    balances,
    movements,
    recordSaleOrReturn,
    refreshFromBackend,
  } = useInventory();

  const [mode, setMode] = useState<Mode>('SALE');
  const [branchId, setBranchId] = useState<string>(normalizeStoreId(activeStoreId) || 'store-vad');
  const [scanInput, setScanInput] = useState('');
  const [selectedVariantId, setSelectedVariantId] = useState<string>('');
  const [qtyInput, setQtyInput] = useState<string>('1');
  const [paymentMode, setPaymentMode] = useState<PaymentMode>('UPI');
  const [referenceInput, setReferenceInput] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [photoMap, setPhotoMap] = useState<Record<string, string>>({});
  const [localRows, setLocalRows] = useState<SalesMovementRow[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const lastGoodRowsRef = useRef<SalesMovementRow[]>([]);

  const isOwner = currentRole === 'OWNER_ADMIN';

  useEffect(() => {
    setLocalRows(readPersistedRows(branchId));
  }, [branchId]);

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

  useEffect(() => {
    let active = true;
    fetch('/api/me', { cache: 'no-store', credentials: 'include' })
      .then((res) => res.text())
      .then((raw) => {
        if (!active || !raw) return;
        const data = JSON.parse(raw);
        if (data?.profile?.role) {
          setCurrentRole(data.profile.role);
        }
        if (data?.profile?.storeId) {
          const normalized = normalizeStoreId(data.profile.storeId);
          setActiveStoreId(normalized);
          setBranchId(normalized);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [setActiveStoreId, setCurrentRole]);

  useEffect(() => {
    if (!isOwner && activeStoreId) {
      setBranchId(normalizeStoreId(activeStoreId));
    }
  }, [activeStoreId, isOwner]);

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

  const activeBranchName = useMemo(() => {
    const found = stores.find((s) => normalizeStoreId(s.id) === normalizeStoreId(branchId));
    if (found) return found.name;
    if (branchId === 'store-mum') return 'Hyderabad Store';
    if (branchId === 'store-del') return 'Vadodara Store';
    return 'Vadodara Boutique';
  }, [stores, branchId]);

  const branchOptions = useMemo(() => {
    if (stores.length > 0) return stores;
    return [
      { id: 'store-vad', name: 'Vadodara Boutique', city: 'Vadodara' },
      { id: 'store-mum', name: 'Hyderabad Store', city: 'Hyderabad' },
      { id: 'store-del', name: 'Vadodara Store', city: 'Vadodara' },
    ];
  }, [stores]);

  const itemsWithStock = useMemo(() => {
    const targetStore = normalizeStoreId(branchId);
    return variants.map((v) => {
      const bal = balances.find(
        (b) => normalizeStoreId(b.storeId) === targetStore && b.variantId === v.id
      );
      const skuKey = (v.sku || '').trim().toUpperCase();
      const photoUrl = (skuKey && photoMap[skuKey]) || v.photoUrl;
      return {
        ...v,
        photoUrl,
        availableQty: Math.max(0, Number(bal?.availableQty) || 0),
      };
    });
  }, [variants, balances, branchId, photoMap]);

  useEffect(() => {
    if (itemsWithStock.length === 0) return;
    if (!selectedVariantId || !itemsWithStock.some((v) => v.id === selectedVariantId)) {
      const inStock = itemsWithStock.find((v) => v.availableQty > 0) ?? itemsWithStock[0];
      setSelectedVariantId(inStock.id);
    }
  }, [itemsWithStock, selectedVariantId]);

  const selectedItem = useMemo(
    () => itemsWithStock.find((v) => v.id === selectedVariantId) ?? itemsWithStock[0],
    [itemsWithStock, selectedVariantId]
  );

  const qty = Math.max(1, Math.floor(Number(qtyInput) || 1));
  const unitPrice = Number(selectedItem?.mrp) || 0;
  const totalAmount = unitPrice * qty;

  const handleFindSku = (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const cleaned = scanInput.trim().toUpperCase();
    if (!cleaned) return;
    const match = itemsWithStock.find(
      (v) =>
        v.sku.trim().toUpperCase() === cleaned ||
        v.styleName.trim().toLowerCase().includes(cleaned.toLowerCase())
    );
    if (!match) {
      setFeedback({ kind: 'err', text: `SKU "${cleaned}" not found at ${activeBranchName}.` });
      return;
    }
    setSelectedVariantId(match.id);
    setFeedback({
      kind: 'ok',
      text: `Selected ${match.sku} (${match.availableQty} in stock at ${activeBranchName}).`,
    });
  };

  const handleSubmitTransaction = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    if (!selectedItem) {
      setFeedback({ kind: 'err', text: 'Select a SKU / item first.' });
      return;
    }

    if (mode === 'SALE' && selectedItem.availableQty < qty) {
      setFeedback({
        kind: 'err',
        text: `Only ${selectedItem.availableQty} unit(s) available at ${activeBranchName}.`,
      });
      return;
    }

    setSubmitting(true);
    try {
      const trimmedRef = referenceInput.trim();
      const apiRes = await fetch('/api/sales', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          storeId: branchId,
          sku: selectedItem.sku,
          type: mode,
          qty,
          paymentMode,
          reference: trimmedRef || undefined,
          actorRole: currentRole,
        }),
      });

      const rawText = await apiRes.text();
      const apiData = rawText
        ? (JSON.parse(rawText) as { error?: string; stockAfter?: number })
        : {};

      if (!apiRes.ok) {
        setFeedback({
          kind: 'err',
          text: apiData.error || `Failed to save ${mode.toLowerCase()} (HTTP ${apiRes.status}).`,
        });
        return;
      }

      // Mirror balance/movement in context without issuing a duplicate POST
      recordSaleOrReturn(
        branchId,
        selectedItem.id,
        mode,
        qty,
        `${trimmedRef || (mode === 'SALE' ? 'COUNTER_SALE' : 'CUSTOMER_RETURN')} • [${paymentMode}]`
      );

      await refreshFromBackend();

      const stockBefore = selectedItem.availableQty;
      const stockAfter =
        typeof apiData.stockAfter === 'number'
          ? apiData.stockAfter
          : mode === 'SALE'
          ? Math.max(0, stockBefore - qty)
          : stockBefore + qty;

      const billLabel = trimmedRef || `${mode}-${Date.now().toString().slice(-4)}`;
      const optimisticRow: SalesMovementRow = {
        id: `local-${Date.now()}`,
        createdAt: new Date().toLocaleString('en-GB', {
          day: '2-digit',
          month: 'short',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        }),
        type: mode,
        storeId: normalizeStoreId(branchId),
        sku: selectedItem.sku.toUpperCase(),
        styleName: selectedItem.styleName,
        photoUrl: selectedItem.photoUrl,
        qty,
        stockBefore,
        stockAfter,
        paymentMode,
        amount: totalAmount,
        reference: `${trimmedRef || (mode === 'SALE' ? 'COUNTER_SALE' : 'CUSTOMER_RETURN')} • [${paymentMode}]`,
      };

      setLocalRows((prev) => [optimisticRow, ...prev]);
      writePersistedRow(optimisticRow);

      notifyTransferToast({
        challanNo: billLabel,
        stage: mode === 'SALE' ? 'Dispatched' : 'Received',
        storeBadge: activeBranchName,
        message:
          mode === 'SALE'
            ? `Sold ${qty} × ${selectedItem.sku} (${paymentMode}, ${formatInr(totalAmount)}) at ${activeBranchName}.`
            : `Restocked ${qty} × ${selectedItem.sku} (${paymentMode}, ${formatInr(totalAmount)}) at ${activeBranchName}.`,
      });

      window.dispatchEvent(new Event('notifications-updated'));
      setReferenceInput('');
      setQtyInput('1');
      setFeedback({
        kind: 'ok',
        text:
          mode === 'SALE'
            ? `Recorded sale of ${qty} × ${selectedItem.sku} at ${activeBranchName}.`
            : `Recorded return of ${qty} × ${selectedItem.sku} at ${activeBranchName}.`,
      });
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Transaction failed.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const movementRows = useMemo<SalesMovementRow[]>(() => {
    const targetStore = normalizeStoreId(branchId);
    const q = searchQuery.trim().toLowerCase();

    const mappedBackend: SalesMovementRow[] = (movements || [])
      .filter((m) => normalizeStoreId(m.storeId) === targetStore)
      .filter((m) => m.type === 'SALE' || m.type === 'RETURN')
      .map((m) => {
        const variant =
          variantById.get(m.variantId) ??
          variantBySku.get(String(m.reference || '').toUpperCase());
        const sku = (variant?.sku || m.variantId || 'SKU').toUpperCase();
        const styleName = variant?.styleName || sku;
        const absQty = Math.abs(Number(m.deltaQty) || 0);
        const stockAfter = Math.max(
          0,
          Number(
            balances.find(
              (b) =>
                normalizeStoreId(b.storeId) === targetStore &&
                b.variantId === m.variantId
            )?.availableQty ?? 0
          )
        );
        const stockBefore =
          m.type === 'SALE'
            ? stockAfter + absQty
            : Math.max(0, stockAfter - absQty);

        const rawRef = String(m.reference || '');
        const parsedMode: PaymentMode = rawRef.includes('CARD')
          ? 'CARD'
          : rawRef.includes('CASH')
          ? 'CASH'
          : 'UPI';

        return {
          id: m.id,
          createdAt: m.createdAt,
          type: m.type as Mode,
          storeId: m.storeId,
          sku,
          styleName,
          photoUrl: photoMap[sku] || variant?.photoUrl,
          qty: absQty,
          stockBefore,
          stockAfter,
          paymentMode: parsedMode,
          amount: absQty * (Number(variant?.mrp) || 0),
          reference: rawRef || '—',
        };
      });

    const storeLocal = localRows.filter((r) => normalizeStoreId(r.storeId) === targetStore);
    const persisted = readPersistedRows(targetStore);
    const baseSource = [...storeLocal, ...persisted, ...mappedBackend];

    const seen = new Set<string>();
    const deduped = baseSource.filter((row) => {
      const key = `${row.sku}|${row.type}|${row.qty}|${row.reference}|${row.createdAt}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });

    if (deduped.length > 0) {
      lastGoodRowsRef.current = deduped;
    }

    const finalRows =
      deduped.length > 0
        ? deduped
        : lastGoodRowsRef.current.filter((r) => normalizeStoreId(r.storeId) === targetStore);

    return finalRows.filter((row) => {
      if (!q) return true;
      return (
        row.sku.toLowerCase().includes(q) ||
        row.styleName.toLowerCase().includes(q) ||
        row.paymentMode.toLowerCase().includes(q) ||
        row.reference.toLowerCase().includes(q)
      );
    });
  }, [movements, localRows, branchId, searchQuery, variantById, variantBySku, balances, photoMap]);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await Promise.all([refreshFromBackend(), loadPhotos()]);
      window.dispatchEvent(new Event('notifications-updated'));
    } finally {
      setRefreshing(false);
    }
  };

  const openReceiptPdf = (row: SalesMovementRow) => {
    const win = window.open('', '_blank', 'width=760,height=840');
    if (!win) return;
    win.document.write(`
      <html>
        <head><title>Receipt ${row.id}</title></head>
        <body style="font-family:system-ui,-apple-system,sans-serif;padding:32px;color:#1c1b1a;">
          <h2 style="margin:0 0 6px;">Amrin Khan — Counter Receipt</h2>
          <p style="margin:0 0 18px;color:#57534e;">${activeBranchName} • ${row.createdAt}</p>
          <p><strong>Type:</strong> ${row.type === 'SALE' ? 'Counter Sale' : 'Customer Return (Restocked)'}</p>
          <p><strong>Item:</strong> ${row.sku} — ${row.styleName}</p>
          <p><strong>Qty:</strong> ${row.qty} (${row.stockBefore} → ${row.stockAfter})</p>
          <p><strong>Payment Mode:</strong> ${row.paymentMode}</p>
          <p><strong>Amount:</strong> ${formatInr(row.amount)}</p>
          <p><strong>Reference:</strong> ${row.reference}</p>
          <script>window.onload = () => window.print();</script>
        </body>
      </html>
    `);
    win.document.close();
  };

  return (
    <div className="space-y-6 bg-[#FAF7F2] min-h-screen p-1">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-stone-900">Counter Sales &amp; Returns</h1>
          <p className="text-sm text-stone-600">
            Sell or return stock belonging to {activeBranchName}, record UPI / Card / Cash payments, update audit logs, and notify {activeBranchName}.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <label htmlFor="branch-select" className="text-xs font-medium text-stone-600">
            Branch:
          </label>
          <select
            id="branch-select"
            disabled={!isOwner}
            value={branchId}
            onChange={(e) => {
              const next = normalizeStoreId(e.target.value);
              setBranchId(next);
              setActiveStoreId(next);
            }}
            className="px-3 py-2 rounded-lg border border-stone-300 bg-white text-xs font-semibold text-stone-900 disabled:opacity-75"
          >
            {branchOptions.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      <section className="bg-white border border-stone-200 rounded-2xl p-5 space-y-5">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setMode('SALE')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-colors ${
              mode === 'SALE'
                ? 'bg-[#1C1B1A] text-white'
                : 'border border-stone-300 bg-white text-stone-800 hover:bg-stone-50'
            }`}
          >
            <ShoppingBag className="w-3.5 h-3.5" />
            Counter Sale (Stock Out)
          </button>

          <button
            type="button"
            onClick={() => setMode('RETURN')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-colors ${
              mode === 'RETURN'
                ? 'bg-[#1C1B1A] text-white'
                : 'border border-stone-300 bg-white text-stone-800 hover:bg-stone-50'
            }`}
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Customer Return (Restock)
          </button>
        </div>

        <form onSubmit={handleFindSku} className="space-y-1.5">
          <label className="block text-xs font-semibold text-stone-800">
            Scan Product SKU / Barcode ({activeBranchName} Only)
          </label>
          <div className="flex gap-2">
            <input
              type="text"
              value={scanInput}
              onChange={(e) => setScanInput(e.target.value)}
              placeholder={`SCAN BARCODE OR TYPE ${activeBranchName.toUpperCase()} SKU`}
              className="flex-1 px-3.5 py-2.5 rounded-lg border border-stone-300 text-xs font-mono uppercase text-stone-900 focus:outline-none focus:border-stone-500"
            />
            <button
              type="submit"
              className="px-4 py-2.5 rounded-lg border border-stone-300 bg-white text-xs font-semibold text-stone-900 hover:bg-stone-50"
            >
              Find SKU
            </button>
          </div>
        </form>

        <form onSubmit={(e) => void handleSubmitTransaction(e)} className="space-y-4">
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-stone-800">
              Select SKU / Item ({activeBranchName})
            </label>
            <select
              value={selectedItem?.id ?? ''}
              onChange={(e) => setSelectedVariantId(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-lg border border-stone-300 bg-white text-xs font-medium text-stone-900"
            >
              {itemsWithStock.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.sku} — {v.styleName} ({v.availableQty} in stock • {formatInr(v.mrp)})
                </option>
              ))}
            </select>
          </div>

          {selectedItem && (
            <div className="flex items-center gap-3.5 p-3.5 rounded-xl border border-stone-200 bg-[#FAF7F2]/60">
              {selectedItem.photoUrl ? (
                <img
                  src={selectedItem.photoUrl}
                  alt={selectedItem.styleName}
                  className="w-12 h-14 rounded object-cover border border-stone-200 shrink-0 bg-white"
                />
              ) : (
                <div className="w-12 h-14 rounded border border-stone-200 bg-white shrink-0" />
              )}
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wide text-[#9A7838]">
                  {selectedItem.sku}
                </p>
                <p className="text-sm font-bold text-stone-900 uppercase">
                  {selectedItem.styleName}
                </p>
                <p className="text-xs text-stone-600 mt-0.5">
                  In stock: <strong>{selectedItem.availableQty}</strong> • {formatInr(selectedItem.mrp)}
                </p>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-stone-800">Quantity</label>
              <input
                type="number"
                min={1}
                value={qtyInput}
                onChange={(e) => setQtyInput(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg border border-stone-300 text-xs font-mono text-stone-900"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-stone-800">Payment Mode</label>
              <select
                value={paymentMode}
                onChange={(e) => setPaymentMode(e.target.value as PaymentMode)}
                className="w-full px-3.5 py-2.5 rounded-lg border border-stone-300 bg-white text-xs text-stone-900"
              >
                <option value="UPI">UPI</option>
                <option value="CARD">CARD</option>
                <option value="CASH">CASH</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-stone-800">
                Customer / Invoice Reference (Optional)
              </label>
              <input
                type="text"
                value={referenceInput}
                onChange={(e) => setReferenceInput(e.target.value)}
                placeholder="e.g. Bill #AK-402 or client name"
                className="w-full px-3.5 py-2.5 rounded-lg border border-stone-300 text-xs text-stone-900"
              />
            </div>
          </div>

          {feedback && (
            <p
              className={`text-xs font-semibold ${
                feedback.kind === 'ok' ? 'text-emerald-700' : 'text-red-700'
              }`}
            >
              {feedback.text}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting || !selectedItem}
            className="px-5 py-2.5 rounded-lg bg-[#1C1B1A] text-white text-xs font-semibold hover:bg-stone-800 disabled:opacity-50"
          >
            {mode === 'SALE'
              ? `Complete Sale (${paymentMode}) & Deduct Stock (${formatInr(totalAmount)})`
              : `Complete Return (${paymentMode}) & Restock (${formatInr(totalAmount)})`}
          </button>
        </form>
      </section>

      <section className="bg-white border border-stone-200 rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-xs font-bold uppercase tracking-wider text-stone-700">
            Stock Movement Table ({activeBranchName.toUpperCase()})
          </h2>

          <div className="flex items-center gap-2">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search SKU, item, mode, ref..."
              className="w-60 px-3 py-1.5 rounded-lg border border-stone-300 text-xs text-stone-900"
            />
            <button
              type="button"
              disabled={refreshing}
              onClick={() => void handleRefresh()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-stone-300 bg-white text-xs font-semibold text-stone-800 hover:bg-stone-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-stone-200 text-stone-600 font-semibold">
                <th className="py-2.5 px-3">Timestamp</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3">SKU / Item</th>
                <th className="py-2.5 px-3">Qty Change</th>
                <th className="py-2.5 px-3">Stock Level</th>
                <th className="py-2.5 px-3">Payment</th>
                <th className="py-2.5 px-3">Amount</th>
                <th className="py-2.5 px-3">Reference</th>
                <th className="py-2.5 px-3 text-right">Receipt</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {movementRows.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-6 px-3 text-center text-stone-500">
                    No counter sales or returns recorded for {activeBranchName} yet.
                  </td>
                </tr>
              ) : (
                movementRows.map((row) => (
                  <tr key={row.id} className="hover:bg-stone-50/70">
                    <td className="py-3 px-3 text-stone-600 whitespace-nowrap font-mono">
                      {row.createdAt}
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <span
                        className={`inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                          row.type === 'RETURN'
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : 'bg-amber-50 text-amber-800 border border-amber-200'
                        }`}
                      >
                        {row.type === 'RETURN' ? 'Restocked' : 'Sold'}
                      </span>
                    </td>
                    <td className="py-3 px-3">
                      <div className="flex items-center gap-2.5">
                        {row.photoUrl ? (
                          <img
                            src={row.photoUrl}
                            alt={row.styleName}
                            className="w-9 h-11 rounded object-cover border border-stone-200 shrink-0"
                          />
                        ) : (
                          <div className="w-9 h-11 rounded border border-stone-200 bg-[#FAF7F2] shrink-0" />
                        )}
                        <div>
                          <p className="font-mono font-semibold text-stone-900">{row.sku}</p>
                          <p className="text-[11px] text-stone-600 uppercase">{row.styleName}</p>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-3 font-mono font-semibold text-stone-900">
                      {row.type === 'RETURN' ? `+${row.qty}` : `-${row.qty}`}
                    </td>
                    <td className="py-3 px-3 font-mono text-stone-700 whitespace-nowrap">
                      {row.stockBefore} → {row.stockAfter}
                    </td>
                    <td className="py-3 px-3 text-stone-800 font-medium">{row.paymentMode}</td>
                    <td className="py-3 px-3 font-mono text-stone-900">
                      {formatInr(row.amount)}
                    </td>
                    <td className="py-3 px-3 text-stone-600">{row.reference}</td>
                    <td className="py-3 px-3 text-right">
                      <button
                        type="button"
                        onClick={() => openReceiptPdf(row)}
                        className="px-2.5 py-1 rounded border border-stone-300 bg-white text-[11px] font-semibold text-stone-800 hover:bg-stone-50"
                      >
                        Receipt PDF
                      </button>
                    </td>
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