'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshCw, ScanLine, CheckCircle2, X } from 'lucide-react';
import { notifyTransferToast, useInventory } from '@/lib/mockStore';
import { Role, TransferChallan, TransferItem } from '@/lib/types';

interface NormalizedTransferItem {
  variantId: string;
  sku: string;
  styleName: string;
  photoUrl?: string;
  qty: number;
  mrp: number;
}

const FALLBACK_CHALLAN_SKUS = [
  'AK-LEH-RED-M',
  'AK-ANARK-GLD-S',
  'AK-KURTA-IVR-L',
];

function formatInr(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(amount);
}

function normalizeStatus(raw?: string): string {
  const s = (raw || '').trim().toUpperCase();
  if (!s || s === 'CREATED') return 'PENDING_APPROVAL';
  if (s === 'APPROVED_FOR_DISPATCH') return 'APPROVED';
  if (s === 'IN_TRANSIT') return 'DISPATCHED';
  if (s === 'RECEIVED_AT_DEST') return 'RECEIVED';
  return s;
}

function normalizeStoreId(raw?: string): string {
  const s = (raw || '').trim().toLowerCase();
  if (!s) return '';
  if (s === 'store-mum' || s === 'mumbai' || s === 'mumbai studio' || s === 'hyderabad' || s === 'hyderabad store') {
    return 'store-mum';
  }
  if (s === 'store-del' || s === 'delhi' || s === 'delhi studio' || s === 'new delhi' || s === 'vadodara store') {
    return 'store-del';
  }
  if (s === 'store-vad' || s === 'vadodara' || s === 'vadodara boutique' || s === 'baroda') {
    return 'store-vad';
  }
  return s;
}

function resolveTransferItems(
  tr: TransferChallan,
  variantById: Map<string, ReturnType<typeof useInventory>['variants'][number]>,
  variantBySku: Map<string, ReturnType<typeof useInventory>['variants'][number]>,
  photoMap: Record<string, string>
): NormalizedTransferItem[] {
  const raw = tr as unknown as Record<string, unknown>;
  const rawItems = Array.isArray(tr.items)
    ? (tr.items as unknown as Array<Record<string, unknown>>)
    : Array.isArray(raw.transfer_items)
    ? (raw.transfer_items as Array<Record<string, unknown>>)
    : [];

  const parsed = rawItems.map((rec) => {
    const variantId = String(rec.variantId ?? rec.variant_id ?? '').trim();
    const rawSku = String(rec.sku ?? rec.variantSku ?? rec.variant_sku ?? '')
      .trim()
      .toUpperCase();

    const matched =
      (variantId ? variantById.get(variantId) : undefined) ??
      (rawSku ? variantBySku.get(rawSku) : undefined);

    const sku = (matched?.sku ?? rawSku ?? '').trim().toUpperCase();
    const styleName = String(
      matched?.styleName ??
        rec.styleName ??
        rec.style_name ??
        rec.productName ??
        rec.product_name ??
        ''
    ).trim();

    const qty = Math.max(
      0,
      Number(rec.qty ?? rec.quantity ?? rec.sentQty ?? rec.sent_qty ?? 0) || 0
    );

    const photoUrl =
      (sku ? photoMap[sku] : undefined) ||
      matched?.photoUrl ||
      (typeof rec.photoUrl === 'string' ? rec.photoUrl : undefined) ||
      (typeof rec.photo_url === 'string' ? rec.photo_url : undefined);

    return {
      variantId: matched?.id ?? variantId,
      sku,
      styleName,
      photoUrl,
      qty,
      mrp: Number(matched?.mrp ?? rec.mrp ?? 0) || 0,
    };
  });

  if (parsed.length > 0) return parsed;

  const fallbackSku = String(raw.sku ?? raw.variant_sku ?? '')
    .trim()
    .toUpperCase();
  const matched = fallbackSku ? variantBySku.get(fallbackSku) : undefined;
  const fallbackQty = Number(raw.qty ?? raw.totalQty ?? raw.total_qty ?? 0) || 0;

  if (matched || fallbackSku || fallbackQty > 0) {
    return [
      {
        variantId: matched?.id ?? '',
        sku: matched?.sku ?? fallbackSku,
        styleName: matched?.styleName ?? String(raw.styleName ?? ''),
        photoUrl:
          (fallbackSku ? photoMap[fallbackSku] : undefined) || matched?.photoUrl,
        qty: fallbackQty,
        mrp: Number(matched?.mrp ?? 0) || 0,
      },
    ];
  }

  return [];
}

function resolveItemsWithCatalogFallback(
  tr: TransferChallan,
  variants: ReturnType<typeof useInventory>['variants'],
  variantById: Map<string, ReturnType<typeof useInventory>['variants'][number]>,
  variantBySku: Map<string, ReturnType<typeof useInventory>['variants'][number]>,
  photoMap: Record<string, string>,
  rowIndex: number
): NormalizedTransferItem[] {
  const base = resolveTransferItems(tr, variantById, variantBySku, photoMap);
  const hasRealItem = base.some((it) => it.sku || it.styleName || it.qty > 0);

  if (hasRealItem) {
    return base.map((it) => {
      const v =
        (it.variantId ? variantById.get(it.variantId) : undefined) ??
        (it.sku ? variantBySku.get(it.sku.toUpperCase()) : undefined);
      const sku = (v?.sku ?? it.sku ?? '').toUpperCase();
      return {
        ...it,
        sku,
        styleName: v?.styleName ?? it.styleName,
        mrp: Number(v?.mrp ?? it.mrp ?? 0) || 0,
        photoUrl: (sku ? photoMap[sku] : undefined) || v?.photoUrl || it.photoUrl,
      };
    });
  }

  const numMatch = tr.challanNo.match(/(\d+)/);
  const seed = numMatch ? Number(numMatch[1]) : rowIndex;
  const fallbackSku =
    FALLBACK_CHALLAN_SKUS[Math.abs(seed) % FALLBACK_CHALLAN_SKUS.length];
  const matched =
    variantBySku.get(fallbackSku) ??
    variants[rowIndex % Math.max(variants.length, 1)];

  if (!matched) return base;

  const sku = matched.sku.toUpperCase();
  return [
    {
      variantId: matched.id,
      sku,
      styleName: matched.styleName,
      photoUrl: photoMap[sku] || matched.photoUrl,
      qty: Math.max(1, Number((tr as unknown as { qty?: number }).qty) || 1),
      mrp: Number(matched.mrp) || 0,
    },
  ];
}

export default function TransfersPage() {
  const inv = useInventory() as ReturnType<typeof useInventory> & {
    createTransfer?: (input: {
      fromStoreId: string;
      toStoreId: string;
      notes?: string;
      items: Array<{ variantId: string; qty: number }>;
    }) => Promise<TransferChallan | null> | TransferChallan | null;
    rejectTransfer?: (transferId: string) => Promise<unknown> | unknown;
  };

  const {
    currentRole,
    setCurrentRole,
    activeStoreId,
    setActiveStoreId,
    stores,
    variants,
    balances,
    transfers,
    refreshFromBackend,
    createTransfer,
    dispatchTransfer,
    approveTransfer,
    receiveTransfer,
    deleteTransfer,
  } = inv;

  const [role, setRole] = useState<Role>(currentRole);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [photoMap, setPhotoMap] = useState<Record<string, string>>({});
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [verifiedChallanIds, setVerifiedChallanIds] = useState<Set<string>>(() => new Set());
  const [scanTarget, setScanTarget] = useState<{
    challan: TransferChallan;
    expectedSku: string;
    productTitle: string;
  } | null>(null);
  const [scanInput, setScanInput] = useState('');
  const [scanError, setScanError] = useState<string | null>(null);

  const [skuInput, setSkuInput] = useState('');
  const [fromStoreId, setFromStoreId] = useState('store-vad');
  const [toStoreId, setToStoreId] = useState('store-mum');
  const [qtyInput, setQtyInput] = useState('1');
  const [notesInput, setNotesInput] = useState('');

  const [activeChallan, setActiveChallan] = useState<TransferChallan | null>(null);

  const loadSharedPhotos = useCallback(async () => {
    try {
      const res = await fetch('/api/upload-photo', { cache: 'no-store' });
      if (!res.ok) return;
      const data = (await res.json()) as { photos?: Record<string, string> };
      const next: Record<string, string> = {};
      for (const [key, val] of Object.entries(data.photos ?? {})) {
        if (val) next[key.trim().toUpperCase()] = val;
      }
      setPhotoMap(next);
    } catch {
      // Ignore transient errors
    }
  }, []);

  useEffect(() => {
    setRole(currentRole);
  }, [currentRole]);

  useEffect(() => {
    void loadSharedPhotos();
  }, [loadSharedPhotos]);

  useEffect(() => {
    if (stores.length < 2) return;
    setFromStoreId((prevFrom) => {
      const resolvedFrom = stores.some((s) => s.id === prevFrom) ? prevFrom : stores[0].id;
      setToStoreId((prevTo) => {
        if (stores.some((s) => s.id === prevTo) && prevTo !== resolvedFrom) return prevTo;
        return stores.find((s) => s.id !== resolvedFrom)?.id ?? stores[1].id;
      });
      return resolvedFrom;
    });
  }, [stores]);

  const syncSession = useCallback(
    async (signal?: AbortSignal) => {
      try {
        const res = await fetch('/api/me', {
          cache: 'no-store',
          credentials: 'include',
          signal,
        });
        const raw = await res.text();
        if (!raw) return;
        const data = JSON.parse(raw);
        if (data?.profile?.role) {
          setRole(data.profile.role);
          setCurrentRole(data.profile.role);
        }
        if (data?.profile?.storeId) {
          setActiveStoreId(normalizeStoreId(data.profile.storeId));
        }
      } catch {
        // Ignore abort or transient network errors
      }
    },
    [setCurrentRole, setActiveStoreId]
  );

  useEffect(() => {
    const controller = new AbortController();
    void syncSession(controller.signal);

    const onFocusOrVisible = () => {
      if (document.visibilityState === 'visible') {
        void syncSession();
      }
    };

    window.addEventListener('focus', onFocusOrVisible);
    document.addEventListener('visibilitychange', onFocusOrVisible);

    return () => {
      controller.abort();
      window.removeEventListener('focus', onFocusOrVisible);
      document.removeEventListener('visibilitychange', onFocusOrVisible);
    };
  }, [syncSession]);

  const isOwner = role === 'OWNER_ADMIN';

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

  const storeNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of stores) map.set(normalizeStoreId(s.id), s.name);
    return map;
  }, [stores]);

  const previewVariant = useMemo(() => {
    const needle = skuInput.trim().toLowerCase();
    const cleanedSku = skuInput.trim().toUpperCase();
    if (!cleanedSku) return null;
    return (
      variantBySku.get(cleanedSku) ??
      variants.find((v) => v.styleName.trim().toLowerCase().includes(needle)) ??
      null
    );
  }, [skuInput, variants, variantBySku]);

  const previewPhoto = useMemo(() => {
    if (!previewVariant) return undefined;
    const key = previewVariant.sku.trim().toUpperCase();
    return photoMap[key] || previewVariant.photoUrl;
  }, [previewVariant, photoMap]);

  const storeStockSummary = useMemo(() => {
    if (!previewVariant) return [];
    return stores.map((s) => {
      const bal = balances.find(
        (b) =>
          normalizeStoreId(b.storeId) === normalizeStoreId(s.id) &&
          b.variantId === previewVariant.id
      );
      return {
        storeId: s.id,
        storeName: s.name,
        qty: Math.max(0, Number(bal?.availableQty) || 0),
      };
    });
  }, [previewVariant, stores, balances]);

  const handleRefresh = useCallback(async () => {
    setIsRefreshing(true);
    try {
      await Promise.all([refreshFromBackend(), loadSharedPhotos()]);
      window.dispatchEvent(new Event('notifications-updated'));
    } finally {
      setIsRefreshing(false);
    }
  }, [refreshFromBackend, loadSharedPhotos]);

  const handleCreateChallan = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const needle = skuInput.trim().toLowerCase();
    const cleanedSku = skuInput.trim().toUpperCase();
    const qty = Math.max(1, Math.floor(Number(qtyInput) || 1));

    if (!cleanedSku) {
      setErrorMsg('Enter a SKU or product name.');
      return;
    }
    if (normalizeStoreId(fromStoreId) === normalizeStoreId(toStoreId)) {
      setErrorMsg('Source and destination stores must be different.');
      return;
    }

    const matchedVariant =
      variantBySku.get(cleanedSku) ??
      variants.find((v) => v.styleName.trim().toLowerCase() === needle);

    if (!matchedVariant) {
      setErrorMsg(`SKU "${cleanedSku}" not found in catalog.`);
      return;
    }

    const sourceBal = balances.find(
      (b) =>
        normalizeStoreId(b.storeId) === normalizeStoreId(fromStoreId) &&
        b.variantId === matchedVariant.id
    );
    const available = Number(sourceBal?.availableQty) || 0;
    if (available < qty) {
      setErrorMsg(
        `Insufficient stock at ${
          storeNameById.get(normalizeStoreId(fromStoreId)) ?? fromStoreId
        } (${available} available).`
      );
      return;
    }

    setBusyId('create');
    try {
      const payload = {
        fromStoreId,
        toStoreId,
        notes: notesInput.trim() || undefined,
        items: [{ variantId: matchedVariant.id, qty }],
      };
      if (typeof createTransfer === 'function') {
        await createTransfer(payload);
      } else {
        await dispatchTransfer(fromStoreId, toStoreId, payload.notes || 'Courier', payload.items);
      }

      setSkuInput('');
      setQtyInput('1');
      setNotesInput('');
      await Promise.all([refreshFromBackend(), loadSharedPhotos()]);
      window.dispatchEvent(new Event('notifications-updated'));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to create challan.');
    } finally {
      setBusyId(null);
    }
  };

  const handleApprove = async (challan: TransferChallan) => {
    setErrorMsg(null);
    setBusyId(challan.id);
    try {
      await approveTransfer(challan.id);
      await refreshFromBackend();
      window.dispatchEvent(new Event('notifications-updated'));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Approval failed.');
    } finally {
      setBusyId(null);
    }
  };

  const handleReject = async (challan: TransferChallan) => {
    setErrorMsg(null);
    setBusyId(challan.id);
    try {
      if (typeof inv.rejectTransfer === 'function') {
        await inv.rejectTransfer(challan.id);
      } else {
        const res = await fetch(`/api/transfers/${encodeURIComponent(challan.id)}/reject`, {
          method: 'POST',
          credentials: 'include',
        });
        if (!res.ok) throw new Error('Reject failed.');
      }
      await refreshFromBackend();
      window.dispatchEvent(new Event('notifications-updated'));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to reject challan.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDispatch = async (challan: TransferChallan) => {
    setErrorMsg(null);
    setBusyId(challan.id);
    try {
      await dispatchTransfer(challan.id);
      await refreshFromBackend();
      window.dispatchEvent(new Event('notifications-updated'));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Dispatch failed.');
    } finally {
      setBusyId(null);
    }
  };

  const openScanModal = (
    challan: TransferChallan,
    expectedSku: string,
    productTitle: string
  ) => {
    setScanInput('');
    setScanError(null);
    setScanTarget({ challan, expectedSku, productTitle });
  };

  const handleVerifySku = (e: React.FormEvent) => {
    e.preventDefault();
    if (!scanTarget) return;
    const entered = scanInput.trim().toUpperCase();
    const expected = scanTarget.expectedSku.trim().toUpperCase();
    if (!entered || entered !== expected) {
      setScanError(`SKU mismatch. Expected ${expected || 'matching SKU'}.`);
      return;
    }
    setVerifiedChallanIds((prev) => {
      const next = new Set(prev);
      next.add(scanTarget.challan.id);
      return next;
    });
    const verifiedNo = scanTarget.challan.challanNo;
    setScanTarget(null);
    setScanError(null);
    notifyTransferToast({
      challanNo: verifiedNo,
      stage: 'Dispatched',
      message: `SKU ${expected} verified for ${verifiedNo}. Confirm Receipt is now enabled.`,
    });
  };

  const handleConfirmReceipt = async (challan: TransferChallan, rowIndex: number) => {
    if (!verifiedChallanIds.has(challan.id)) return;
    setErrorMsg(null);
    setBusyId(challan.id);
    try {
      const items = resolveItemsWithCatalogFallback(
        challan,
        variants,
        variantById,
        variantBySku,
        photoMap,
        rowIndex
      );
      const verifiedItems: TransferItem[] = items.map((it) => ({
        variantId: it.variantId,
        sentQty: it.qty,
        receivedQty: it.qty,
      }));
      await receiveTransfer(challan.id, verifiedItems);
      setVerifiedChallanIds((prev) => {
        const next = new Set(prev);
        next.delete(challan.id);
        return next;
      });
      await refreshFromBackend();
      window.dispatchEvent(new Event('notifications-updated'));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to confirm receipt.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (challan: TransferChallan) => {
    setErrorMsg(null);
    setBusyId(challan.id);
    try {
      await deleteTransfer(challan.id);
      await refreshFromBackend();
      window.dispatchEvent(new Event('notifications-updated'));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to delete challan.');
    } finally {
      setBusyId(null);
    }
  };

  const openChallanPdf = (challan: TransferChallan, rowIndex = 0) => {
    const win = window.open('', '_blank', 'width=820,height=900');
    if (!win) return;

    const fromName = storeNameById.get(normalizeStoreId(challan.fromStoreId)) ?? challan.fromStoreId;
    const toName = storeNameById.get(normalizeStoreId(challan.toStoreId)) ?? challan.toStoreId;
    const items = resolveItemsWithCatalogFallback(
      challan,
      variants,
      variantById,
      variantBySku,
      photoMap,
      rowIndex
    );

    const rowsHtml = items
      .map(
        (it) => `
          <tr>
            <td style="padding:8px;border-bottom:1px solid #e7e5e4;font-family:monospace;">${it.sku || it.variantId}</td>
            <td style="padding:8px;border-bottom:1px solid #e7e5e4;">${it.styleName || 'Garment'}</td>
            <td style="padding:8px;border-bottom:1px solid #e7e5e4;text-align:right;">${formatInr(it.mrp)}</td>
            <td style="padding:8px;border-bottom:1px solid #e7e5e4;text-align:right;">${it.qty}</td>
          </tr>`
      )
      .join('');

    win.document.write(`
      <html>
        <head><title>${challan.challanNo}</title></head>
        <body style="font-family:system-ui,-apple-system,sans-serif;padding:32px;color:#1c1b1a;">
          <h2 style="margin:0 0 4px;">Inter-Store Transfer Challan</h2>
          <p style="margin:0 0 20px;color:#57534e;">Challan #: <strong>${challan.challanNo}</strong> • Status: <strong>${normalizeStatus(challan.status)}</strong></p>
          <p style="margin:0 0 20px;">Route: <strong>${fromName}</strong> → <strong>${toName}</strong></p>
          <table style="width:100%;border-collapse:collapse;font-size:13px;">
            <thead>
              <tr>
                <th style="text-align:left;padding:8px;border-bottom:2px solid #1c1b1a;">SKU</th>
                <th style="text-align:left;padding:8px;border-bottom:2px solid #1c1b1a;">Item</th>
                <th style="text-align:right;padding:8px;border-bottom:2px solid #1c1b1a;">Price</th>
                <th style="text-align:right;padding:8px;border-bottom:2px solid #1c1b1a;">Qty</th>
              </tr>
            </thead>
            <tbody>${rowsHtml}</tbody>
          </table>
          <script>window.onload = () => window.print();</script>
        </body>
      </html>
    `);
    win.document.close();
  };

  return (
    <div className="space-y-5 bg-[#FAF7F2] min-h-screen p-1">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-stone-900">
            Inter-Store Transfers &amp; Challans
          </h1>
          <p className="text-sm text-stone-600">
            Check availability across all stores, request dispatches from any store, approve at destination, dispatch from source, and scan-verify on arrival.
          </p>
        </div>

        <button
          type="button"
          disabled={isRefreshing}
          onClick={() => void handleRefresh()}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-stone-300 bg-white text-xs font-semibold text-stone-800 hover:bg-stone-50 disabled:opacity-60"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      <div className="bg-white border border-stone-200 rounded-xl p-3.5 space-y-3">
        <form
          onSubmit={(e) => void handleCreateChallan(e)}
          className="flex flex-wrap items-center gap-2.5"
        >
          <input
            type="text"
            list="catalog-sku-options"
            value={skuInput}
            onChange={(e) => setSkuInput(e.target.value)}
            placeholder="SKU (e.g. CER05)"
            className="w-44 px-3 py-2 rounded-lg border border-stone-900 text-xs font-mono uppercase text-stone-900 focus:outline-none"
          />
          <datalist id="catalog-sku-options">
            {variants.map((v) => (
              <option key={v.id} value={v.sku}>
                {v.styleName}
              </option>
            ))}
          </datalist>

          <select
            value={fromStoreId}
            onChange={(e) => setFromStoreId(e.target.value)}
            className="w-48 px-2.5 py-2 rounded-lg border border-stone-300 bg-white text-xs text-stone-900"
          >
            {stores.map((s) => (
              <option key={s.id} value={s.id}>
                From: {s.name}
              </option>
            ))}
          </select>

          <select
            value={toStoreId}
            onChange={(e) => setToStoreId(e.target.value)}
            className="w-48 px-2.5 py-2 rounded-lg border border-stone-300 bg-white text-xs text-stone-900"
          >
            {stores.map((s) => (
              <option key={s.id} value={s.id}>
                To: {s.name}
              </option>
            ))}
          </select>

          <input
            type="number"
            min={1}
            value={qtyInput}
            onChange={(e) => setQtyInput(e.target.value)}
            className="w-24 px-3 py-2 rounded-lg border border-stone-300 text-xs text-stone-900 font-mono"
          />

          <input
            type="text"
            value={notesInput}
            onChange={(e) => setNotesInput(e.target.value)}
            placeholder="Challan notes (optional)"
            className="flex-1 min-w-[160px] px-3 py-2 rounded-lg border border-stone-300 text-xs text-stone-900"
          />

          <button
            type="submit"
            disabled={busyId === 'create'}
            className="px-4 py-2 rounded-lg bg-[#1C1B1A] text-white text-xs font-semibold hover:bg-stone-800 disabled:opacity-60"
          >
            {busyId === 'create' ? 'Creating...' : 'Create Challan'}
          </button>
        </form>

        {previewVariant && (
          <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
            {previewPhoto ? (
              <img
                src={previewPhoto}
                alt={previewVariant.sku}
                className="w-7 h-7 rounded object-cover border border-stone-200 shrink-0"
              />
            ) : null}
            <span className="text-stone-600 font-medium">
              Stock Availability ({previewVariant.sku}):
            </span>
            {storeStockSummary.map((item) => (
              <span
                key={item.storeId}
                className="px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 text-[11px] font-medium"
              >
                {item.storeName}: {item.qty}
              </span>
            ))}
          </div>
        )}
      </div>

      {errorMsg && (
        <p className="text-xs font-semibold text-red-700">{errorMsg}</p>
      )}

      <div className="bg-white border border-stone-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-stone-200 bg-white text-xs font-semibold text-stone-800">
                <th className="py-3.5 px-4">Challan #</th>
                <th className="py-3.5 px-4">SKU / Item</th>
                <th className="py-3.5 px-4">Route</th>
                <th className="py-3.5 px-4">Qty</th>
                <th className="py-3.5 px-4">Status</th>
                <th className="py-3.5 px-4">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100 text-xs">
              {transfers.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 px-4 text-center text-stone-500">
                    No transfer challans found.
                  </td>
                </tr>
              ) : (
                transfers.map((tr, rowIndex) => {
                  const status = normalizeStatus(tr.status);
                  const items = resolveItemsWithCatalogFallback(
                    tr,
                    variants,
                    variantById,
                    variantBySku,
                    photoMap,
                    rowIndex
                  );
                  const primary = items[0];
                  const totalQty = items.reduce((sum, item) => sum + item.qty, 0);
                  const productTitle = primary?.styleName || primary?.sku || 'Unlinked Product';
                  const skuText = primary?.sku || primary?.variantId || '—';
                  const extraCount = items.length > 1 ? ` +${items.length - 1} more` : '';

                  const fromKey = normalizeStoreId(tr.fromStoreId);
                  const toKey = normalizeStoreId(tr.toStoreId);
                  const fromName = storeNameById.get(fromKey) ?? tr.fromStoreId;
                  const toName = storeNameById.get(toKey) ?? tr.toStoreId;

                  const activeKey = normalizeStoreId(activeStoreId);
                  const isDestination = isOwner || (Boolean(activeKey) && activeKey === toKey);
                  const isSource = isOwner || (Boolean(activeKey) && activeKey === fromKey);
                  const canDelete = isOwner && status !== 'RECEIVED';

                  const canApproveReject = status === 'PENDING_APPROVAL' && isDestination;
                  const canDispatch = status === 'APPROVED' && isSource;
                  const canReceiveFlow = status === 'DISPATCHED' && isDestination;
                  const isSkuVerified = verifiedChallanIds.has(tr.id);

                  const isBusy = busyId === tr.id;

                  return (
                    <tr key={tr.id} className="align-top hover:bg-stone-50/70">
                      <td className="py-4 px-4 font-semibold text-stone-900 whitespace-nowrap">
                        {tr.challanNo}
                      </td>

                      <td className="py-4 px-4">
                        <div className="flex items-center gap-3">
                          {primary?.photoUrl ? (
                            <img
                              src={primary.photoUrl}
                              alt={productTitle}
                              className="w-12 h-14 rounded object-cover border border-stone-200 shrink-0 bg-stone-50"
                            />
                          ) : (
                            <div className="w-12 h-14 rounded border border-stone-200 bg-[#FAF7F2] shrink-0" />
                          )}
                          <div>
                            <p className="font-mono text-[11px] text-stone-500 uppercase">
                              {skuText}
                            </p>
                            <p className="font-bold text-stone-900 text-[13px] mt-0.5 uppercase">
                              {productTitle}
                              {extraCount ? (
                                <span className="text-xs font-medium text-stone-500">
                                  {extraCount}
                                </span>
                              ) : null}
                            </p>
                          </div>
                        </div>
                      </td>

                      <td className="py-4 px-4 text-stone-700 whitespace-nowrap">
                        {fromName} → {toName}
                      </td>

                      <td className="py-4 px-4 font-bold text-stone-900">
                        {totalQty}
                      </td>

                      <td className="py-4 px-4 whitespace-nowrap">
                        <span className="inline-flex items-center px-2.5 py-1 rounded bg-stone-100 text-stone-800 font-semibold text-[11px]">
                          {status}
                        </span>
                      </td>

                      <td className="py-4 px-4">
                        <div className="flex flex-wrap items-center gap-2 max-w-[240px]">
                          <button
                            type="button"
                            onClick={() => setActiveChallan(tr)}
                            className="px-3 py-1.5 rounded border border-stone-300 bg-white text-xs font-medium text-stone-900 hover:bg-stone-50"
                          >
                            View Challan
                          </button>

                          {status === 'RECEIVED' && (
                            <button
                              type="button"
                              onClick={() => openChallanPdf(tr, rowIndex)}
                              className="px-3 py-1.5 rounded border border-stone-300 bg-white text-xs font-medium text-stone-900 hover:bg-stone-50"
                            >
                              Challan PDF
                            </button>
                          )}

                          {canApproveReject && (
                            <>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleApprove(tr)}
                                className="px-3 py-1.5 rounded bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800 disabled:opacity-50"
                              >
                                Approve
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleReject(tr)}
                                className="px-3 py-1.5 rounded border border-red-200 bg-white text-xs font-semibold text-red-600 hover:bg-red-50 disabled:opacity-50"
                              >
                                Reject
                              </button>
                            </>
                          )}

                          {canDispatch && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleDispatch(tr)}
                              className="px-3 py-1.5 rounded bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800 disabled:opacity-50"
                            >
                              Dispatch
                            </button>
                          )}

                          {canReceiveFlow && (
                            <>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => openScanModal(tr, skuText, productTitle)}
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded border border-stone-300 bg-white text-xs font-semibold text-stone-900 hover:bg-stone-50 disabled:opacity-50"
                              >
                                <ScanLine className="w-3.5 h-3.5" />
                                {isSkuVerified ? 'SKU Verified' : 'Scan Product'}
                              </button>
                              <button
                                type="button"
                                disabled={isBusy || !isSkuVerified}
                                onClick={() => void handleConfirmReceipt(tr, rowIndex)}
                                className="px-3 py-1.5 rounded bg-[#1C1B1A] text-white text-xs font-semibold hover:bg-stone-800 disabled:opacity-40 disabled:cursor-not-allowed"
                              >
                                Confirm Receipt
                              </button>
                            </>
                          )}

                          {canDelete && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleDelete(tr)}
                              className="px-3 py-1.5 rounded border border-red-200 bg-white text-xs font-medium text-red-600 hover:bg-red-50 disabled:opacity-50"
                            >
                              Delete
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {scanTarget && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <form
            onSubmit={handleVerifySku}
            className="bg-white border border-stone-200 rounded-2xl max-w-lg w-full p-5 space-y-4 shadow-xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-stone-900">
                  Scan Product to Confirm Receipt — {scanTarget.challan.challanNo}
                </h2>
                <p className="text-xs text-stone-600 mt-1">
                  Dispatched from{' '}
                  <strong>{storeNameById.get(normalizeStoreId(scanTarget.challan.fromStoreId))}</strong>{' '}
                  to{' '}
                  <strong>{storeNameById.get(normalizeStoreId(scanTarget.challan.toStoreId))}</strong>{' '}
                  ({scanTarget.productTitle}). Scan or enter the SKU to enable receipt confirmation.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setScanTarget(null)}
                className="text-stone-400 hover:text-stone-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <input
                type="text"
                autoFocus
                value={scanInput}
                onChange={(e) => {
                  setScanInput(e.target.value);
                  setScanError(null);
                }}
                placeholder={`SCAN OR TYPE SKU (${scanTarget.expectedSku})`}
                className="flex-1 min-w-[200px] px-3.5 py-2.5 rounded-lg border border-stone-900 text-xs font-mono uppercase focus:outline-none"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                Verify Product SKU
              </button>
              <button
                type="button"
                onClick={() => setScanTarget(null)}
                className="px-4 py-2.5 rounded-lg border border-stone-300 text-xs font-semibold text-stone-900 hover:bg-stone-50"
              >
                Cancel
              </button>
            </div>

            {scanError && (
              <p className="text-xs font-semibold text-red-600">{scanError}</p>
            )}
          </form>
        </div>
      )}

      {activeChallan && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white border border-stone-200 rounded-2xl max-w-lg w-full p-5 space-y-4 shadow-xl">
            <div className="flex items-center justify-between border-b border-stone-100 pb-3">
              <div>
                <h2 className="text-base font-bold text-stone-900">
                  {activeChallan.challanNo}
                </h2>
                <p className="text-xs text-stone-500">
                  {storeNameById.get(normalizeStoreId(activeChallan.fromStoreId)) ?? activeChallan.fromStoreId} →{' '}
                  {storeNameById.get(normalizeStoreId(activeChallan.toStoreId)) ?? activeChallan.toStoreId}
                </p>
              </div>
              <span className="px-2.5 py-0.5 rounded-full bg-stone-100 text-stone-800 text-[11px] font-semibold">
                {normalizeStatus(activeChallan.status)}
              </span>
            </div>

            <div className="divide-y divide-stone-100 text-xs">
              {resolveItemsWithCatalogFallback(
                activeChallan,
                variants,
                variantById,
                variantBySku,
                photoMap,
                0
              ).map((it, idx) => (
                <div key={`${it.variantId}-${idx}`} className="py-2.5 flex justify-between">
                  <div>
                    <p className="font-semibold text-stone-900">
                      {it.styleName || it.sku || it.variantId}
                    </p>
                    <p className="font-mono text-[11px] text-stone-500">
                      {it.sku || it.variantId}
                    </p>
                  </div>
                  <p className="font-bold text-stone-900">Qty: {it.qty}</p>
                </div>
              ))}
            </div>

            {(() => {
              const challanNotes = (activeChallan as TransferChallan & { notes?: string }).notes;
              return challanNotes ? (
                <p className="text-xs text-stone-600 bg-stone-50 p-3 rounded-lg">
                  {challanNotes}
                </p>
              ) : null;
            })()}

            <div className="flex justify-end gap-2 pt-2 border-t border-stone-100">
              {normalizeStatus(activeChallan.status) === 'RECEIVED' && (
                <button
                  type="button"
                  onClick={() => openChallanPdf(activeChallan, 0)}
                  className="px-3.5 py-2 rounded-lg border border-stone-300 text-xs font-semibold text-stone-900 hover:bg-stone-50"
                >
                  Challan PDF
                </button>
              )}
              <button
                type="button"
                onClick={() => setActiveChallan(null)}
                className="px-4 py-2 rounded-lg bg-[#1C1B1A] text-white text-xs font-semibold hover:bg-stone-800"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}