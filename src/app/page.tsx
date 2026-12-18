'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Bell,
  CheckCircle2,
  FileDown,
  PackageCheck,
  Plus,
  RefreshCw,
  ScanLine,
  Send,
  ShieldCheck,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { useInventory } from '@/lib/mockstore';
import { AppNotification, Role, TransferChallan } from '@/lib/types';
import { extractSkuFromScan } from '@/components/QrScannerBox';

type ChallanWorkflowStatus =
  | 'PENDING_APPROVAL'
  | 'APPROVED'
  | 'DISPATCHED'
  | 'RECEIVED'
  | 'REJECTED';

interface ChallanMeta {
  challanNo: string;
  sku: string;
  styleName: string;
  fromStoreId: string;
  toStoreId: string;
  qty: number;
  notes?: string;
  workflowStatus: ChallanWorkflowStatus;
  skuVerified?: boolean;
}

function makeChallanNumber(): string {
  const d = new Date();
  const ymd = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(
    d.getDate()
  ).padStart(2, '0')}`;
  const rnd = Math.floor(1000 + Math.random() * 9000);
  return `AK-CH-${ymd}-${rnd}`;
}

export default function TransfersPage() {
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
    dispatchTransfer,
    receiveTransfer,
  } = useInventory();

  const [role, setRole] = useState<Role>(currentRole);

  useEffect(() => {
    setRole(currentRole);
  }, [currentRole]);

  useEffect(() => {
    fetch('/api/me', { cache: 'no-store' })
      .then((res) => res.text())
      .then((raw) => {
        if (!raw) return;
        const data = JSON.parse(raw);
        if (data?.profile?.role) {
          setRole(data.profile.role);
          setCurrentRole(data.profile.role);
        }
        if (data?.profile?.storeId) {
          setActiveStoreId(data.profile.storeId);
        }
      })
      .catch(() => {});
  }, [setCurrentRole, setActiveStoreId]);

  const isOwner = role === 'OWNER_ADMIN';
  const currentStoreId = activeStoreId || stores[0]?.id || 'store-vad';

  // Form state
  const [skuInput, setSkuInput] = useState('');
  const [fromStoreId, setFromStoreId] = useState<string>('store-vad');
  const [toStoreId, setToStoreId] = useState<string>('store-mum');
  const [qtyInput, setQtyInput] = useState<string>('1');
  const [notesInput, setNotesInput] = useState<string>('');
  const [bannerMsg, setBannerMsg] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string>('');

  // Store-scoped notifications (sent to both source & destination stores)
  const [storeAlerts, setStoreAlerts] = useState<AppNotification[]>([]);
  const [toastAlert, setToastAlert] = useState<AppNotification | null>(null);

  // Per-challan workflow metadata & deleted IDs
  const [challanMetaMap, setChallanMetaMap] = useState<
    Record<string, ChallanMeta>
  >({});
  const [deletedIds, setDeletedIds] = useState<string[]>([]);

  // Scan SKU modal state for confirming receipt
  const [scanModalChallanId, setScanModalChallanId] = useState<string | null>(
    null
  );
  const [scanCodeInput, setScanCodeInput] = useState<string>('');
  const [scanError, setScanError] = useState<string>('');
  const [verifiedChallanIds, setVerifiedChallanIds] = useState<string[]>([]);

  // View challan modal
  const [viewingChallanId, setViewingChallanId] = useState<string | null>(null);

  useEffect(() => {
    const vad = stores.find((s) =>
      `${s.id} ${s.name}`.toLowerCase().includes('vad')
    );
    const mum = stores.find((s) =>
      `${s.id} ${s.name}`.toLowerCase().includes('mum')
    );
    if (vad) setFromStoreId((prev) => (prev === 'store-vad' ? vad.id : prev));
    if (mum) setToStoreId((prev) => (prev === 'store-mum' ? mum.id : prev));
  }, [stores]);

  const getStoreName = (id: string) =>
    stores.find((s) => s.id === id)?.name ?? id;

  const emitDualStoreNotification = (
    title: string,
    message: string,
    storeIds: string[]
  ) => {
    const uniqueStores = Array.from(new Set(storeIds.filter(Boolean)));
    const newAlerts: AppNotification[] = uniqueStores.map((sId, idx) => ({
      id: `ch-notif-${Date.now()}-${idx}`,
      title,
      message,
      storeId: sId,
      recipientRole: 'STORE_MANAGER',
      isRead: false,
      createdAt: 'Just now',
    }));

    setStoreAlerts((prev) => [...newAlerts, ...prev]);
    if (newAlerts[0]) {
      setToastAlert(newAlerts[0]);
      setTimeout(() => {
        setToastAlert((cur) => (cur?.id === newAlerts[0].id ? null : cur));
      }, 5000);
    }
    window.dispatchEvent(new Event('notifications-updated'));
  };

  const visibleChallans = useMemo(() => {
    return transfers.filter((t) => !deletedIds.includes(t.id));
  }, [transfers, deletedIds]);

  const getMeta = (t: TransferChallan): ChallanMeta => {
    const existing = challanMetaMap[t.id];
    if (existing) return existing;

    const firstItem = t.items?.[0];
    const matchedVariant = variants.find((v) => v.id === firstItem?.variantId);
    const workflowStatus: ChallanWorkflowStatus =
      t.status === 'RECEIVED'
        ? 'RECEIVED'
        : t.status === 'IN_TRANSIT'
        ? 'DISPATCHED'
        : 'PENDING_APPROVAL';

    return {
      challanNo: t.challanNo || makeChallanNumber(),
      sku: matchedVariant?.sku || variants[0]?.sku || 'AK-GAL-001',
      styleName:
        matchedVariant?.styleName ||
        variants[0]?.styleName ||
        'Galicha Handloom Kurta',
      fromStoreId: t.fromStoreId,
      toStoreId: t.toStoreId,
      qty: firstItem?.sentQty || 1,
      workflowStatus,
    };
  };

  const handleCreateChallan = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setBannerMsg('');

    const cleanSku = extractSkuFromScan(skuInput);
    if (!cleanSku) {
      setErrorMsg('Enter or scan a product SKU (e.g. AK-GAL-001).');
      return;
    }

    if (fromStoreId === toStoreId) {
      setErrorMsg('Source store and destination store must be different.');
      return;
    }

    const qty = Math.max(1, Math.floor(Number(qtyInput) || 1));
    const variant =
      variants.find((v) => v.sku.toUpperCase() === cleanSku) ?? variants[0];

    if (!variant) {
      setErrorMsg(`SKU "${cleanSku}" not found in catalog.`);
      return;
    }

    const created = dispatchTransfer(
      fromStoreId,
      toStoreId,
      notesInput.trim() || 'Inter-Store Challan',
      [{ variantId: variant.id, qty }]
    );

    const challanNo = makeChallanNumber();
    setChallanMetaMap((prev) => ({
      ...prev,
      [created.id]: {
        challanNo,
        sku: variant.sku,
        styleName: variant.styleName,
        fromStoreId,
        toStoreId,
        qty,
        notes: notesInput.trim(),
        workflowStatus: 'PENDING_APPROVAL',
      },
    }));

    const fromName = getStoreName(fromStoreId);
    const toName = getStoreName(toStoreId);

    emitDualStoreNotification(
      `Challan Created ${challanNo}`,
      `Challan ${challanNo}: ${qty} × ${variant.sku} (${variant.styleName}) created from ${fromName} to ${toName}. Awaiting approval at ${toName}.`,
      [fromStoreId, toStoreId]
    );

    setBannerMsg(
      `Created challan ${challanNo} (${fromName} → ${toName}). Sent notifications to both stores.`
    );
    setSkuInput('');
    setQtyInput('1');
    setNotesInput('');
  };

  const handleApproveChallan = (t: TransferChallan) => {
    const meta = getMeta(t);
    setChallanMetaMap((prev) => ({
      ...prev,
      [t.id]: { ...meta, workflowStatus: 'APPROVED' },
    }));

    const fromName = getStoreName(meta.fromStoreId);
    const toName = getStoreName(meta.toStoreId);

    emitDualStoreNotification(
      `Challan Approved ${meta.challanNo}`,
      `Challan ${meta.challanNo}: ${meta.qty} × ${meta.sku} (${meta.styleName}) (${fromName} to ${toName}) approved at ${toName}. Ready for dispatch from ${fromName}.`,
      [meta.fromStoreId, meta.toStoreId]
    );

    setBannerMsg(
      `Approved ${meta.challanNo} at ${toName}. Dispatch button is now active at ${fromName}.`
    );
  };

  const handleRejectChallan = (t: TransferChallan) => {
    const meta = getMeta(t);
    setChallanMetaMap((prev) => ({
      ...prev,
      [t.id]: { ...meta, workflowStatus: 'REJECTED' },
    }));

    const fromName = getStoreName(meta.fromStoreId);
    const toName = getStoreName(meta.toStoreId);

    emitDualStoreNotification(
      `Challan Rejected ${meta.challanNo}`,
      `Challan ${meta.challanNo}: ${meta.qty} × ${meta.sku} (${fromName} to ${toName}) was rejected at ${toName}.`,
      [meta.fromStoreId, meta.toStoreId]
    );
  };

  const handleDispatchChallan = (t: TransferChallan) => {
    const meta = getMeta(t);
    setChallanMetaMap((prev) => ({
      ...prev,
      [t.id]: { ...meta, workflowStatus: 'DISPATCHED' },
    }));

    const fromName = getStoreName(meta.fromStoreId);
    const toName = getStoreName(meta.toStoreId);

    emitDualStoreNotification(
      `Inter-Store Dispatch ${meta.challanNo}`,
      `Challan ${meta.challanNo}: ${meta.qty} × ${meta.sku} (${meta.styleName}) dispatched at ${fromName} (${fromName} to ${toName}). Scan SKU ${meta.sku} upon arrival to confirm receipt.`,
      [meta.fromStoreId, meta.toStoreId]
    );

    setBannerMsg(
      `Dispatched ${meta.challanNo} from ${fromName}. Confirm Receipt is now active at ${toName}.`
    );
  };

  const handleVerifyScanSku = (t: TransferChallan) => {
    const meta = getMeta(t);
    const entered = extractSkuFromScan(scanCodeInput);
    if (!entered) {
      setScanError('Enter or scan the product SKU to verify.');
      return;
    }
    if (entered !== meta.sku.toUpperCase()) {
      setScanError(`SKU mismatch: expected ${meta.sku}, got ${entered}.`);
      return;
    }

    setVerifiedChallanIds((prev) =>
      prev.includes(t.id) ? prev : [...prev, t.id]
    );
    setScanModalChallanId(null);
    setScanCodeInput('');
    setScanError('');
  };

  const handleConfirmReceipt = (t: TransferChallan) => {
    const meta = getMeta(t);
    const verifiedItems =
      t.items && t.items.length > 0
        ? t.items.map((item) => ({
            ...item,
            receivedQty: item.sentQty,
          }))
        : [
            {
              variantId:
                variants.find((v) => v.sku === meta.sku)?.id ||
                variants[0]?.id ||
                'var-1',
              sentQty: meta.qty,
              receivedQty: meta.qty,
            },
          ];

    receiveTransfer(t.id, verifiedItems);
    setChallanMetaMap((prev) => ({
      ...prev,
      [t.id]: { ...meta, workflowStatus: 'RECEIVED' },
    }));

    const fromName = getStoreName(meta.fromStoreId);
    const toName = getStoreName(meta.toStoreId);

    emitDualStoreNotification(
      `Challan Received ${meta.challanNo}`,
      `Challan ${meta.challanNo}: ${meta.qty} × ${meta.sku} (${meta.styleName}) (${fromName} to ${toName}) confirmed received at ${toName}.`,
      [meta.fromStoreId, meta.toStoreId]
    );

    setBannerMsg(`Confirmed receipt for challan ${meta.challanNo}.`);
  };

  const handleDeleteChallan = (id: string) => {
    setDeletedIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
  };

  const handleDownloadPdf = (t: TransferChallan) => {
    const meta = getMeta(t);
    const content = [
      `AMRIN KHAN RETAIL — INTER-STORE CHALLAN`,
      `Challan #: ${meta.challanNo}`,
      `Route: ${getStoreName(meta.fromStoreId)} -> ${getStoreName(meta.toStoreId)}`,
      `SKU: ${meta.sku} | Item: ${meta.styleName}`,
      `Qty: ${meta.qty} | Status: ${meta.workflowStatus}`,
      meta.notes ? `Notes: ${meta.notes}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${meta.challanNo}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const activeScanChallan = visibleChallans.find(
    (t) => t.id === scanModalChallanId
  );
  const activeViewChallan = visibleChallans.find(
    (t) => t.id === viewingChallanId
  );

  return (
    <div className="space-y-6">
      {/* Toast Notification */}
      {toastAlert && (
        <div className="fixed bottom-5 right-5 z-50 max-w-sm rounded-xl bg-[#1C1B1A] text-[#FAF7F2] border border-[#D4AF37]/60 p-4 shadow-2xl">
          <div className="flex items-start gap-2.5">
            <Bell className="w-4 h-4 text-[#D4AF37] shrink-0 mt-0.5" />
            <div className="text-xs space-y-1">
              <p className="font-bold text-[#D4AF37]">{toastAlert.title}</p>
              <p className="text-stone-200 leading-relaxed">
                {toastAlert.message}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Page Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-stone-900">
            Inter-Store Transfers &amp; Challans
          </h1>
          <p className="text-sm text-stone-600">
            Create challan → approve at other store → dispatch from source store → scan &amp; confirm receipt at destination.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void refreshFromBackend()}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-stone-200 bg-white text-xs font-semibold text-stone-800 hover:bg-stone-50"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Refresh
        </button>
      </div>

      {/* Create Challan Form */}
      <form
        onSubmit={handleCreateChallan}
        className="bg-white border border-stone-200 rounded-xl p-4 flex flex-wrap items-center gap-2.5"
      >
        <input
          type="text"
          value={skuInput}
          onChange={(e) => setSkuInput(e.target.value)}
          placeholder="SKU (e.g. AK-GAL-01)"
          list="challan-sku-suggestions"
          className="w-44 px-3 py-2 rounded-lg border border-stone-200 text-xs font-mono text-stone-900 focus:outline-none focus:border-stone-400"
        />
        <datalist id="challan-sku-suggestions">
          {variants.map((v) => (
            <option key={v.id} value={v.sku}>
              {v.styleName}
            </option>
          ))}
        </datalist>

        <select
          value={fromStoreId}
          onChange={(e) => setFromStoreId(e.target.value)}
          aria-label="From store"
          className="px-3 py-2 rounded-lg border border-stone-200 bg-white text-xs font-medium text-stone-900 focus:outline-none"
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
          aria-label="To store"
          className="px-3 py-2 rounded-lg border border-stone-200 bg-white text-xs font-medium text-stone-900 focus:outline-none"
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
          className="w-20 px-3 py-2 rounded-lg border border-stone-200 text-xs font-mono text-stone-900 focus:outline-none"
        />

        <input
          type="text"
          value={notesInput}
          onChange={(e) => setNotesInput(e.target.value)}
          placeholder="Challan notes (optional)"
          className="flex-1 min-w-44 px-3 py-2 rounded-lg border border-stone-200 text-xs text-stone-900 focus:outline-none"
        />

        <button
          type="submit"
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1C1B1A] text-white text-xs font-semibold hover:bg-stone-800"
        >
          <Plus className="w-3.5 h-3.5" />
          Create Challan
        </button>
      </form>

      {errorMsg && (
        <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs font-semibold text-red-800">
          {errorMsg}
        </div>
      )}
      {bannerMsg && (
        <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-900 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          {bannerMsg}
        </div>
      )}

      {/* Challans Table */}
      <div className="bg-white border border-stone-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-stone-200 bg-white text-xs font-semibold text-stone-700">
                <th className="py-3.5 px-4">Challan #</th>
                <th className="py-3.5 px-4">SKU / Item</th>
                <th className="py-3.5 px-4">Route</th>
                <th className="py-3.5 px-4">Qty</th>
                <th className="py-3.5 px-4">Status</th>
                <th className="py-3.5 px-4">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100 text-xs">
              {visibleChallans.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 px-4 text-center text-stone-500">
                    No challans created yet. Use the form above to create a challan.
                  </td>
                </tr>
              ) : (
                visibleChallans.map((t) => {
                  const meta = getMeta(t);
                  const fromName = getStoreName(meta.fromStoreId);
                  const toName = getStoreName(meta.toStoreId);

                  // Role/store permissions for each step:
                  // 1. Approval: destination store manager (or Owner)
                  const canApproveHere =
                    isOwner || currentStoreId === meta.toStoreId;
                  // 2. Dispatch: source store manager (or Owner) after approval
                  const canDispatchHere =
                    isOwner || currentStoreId === meta.fromStoreId;
                  // 3. Confirm Receipt: destination store manager (or Owner) after dispatch
                  const canReceiveHere =
                    isOwner || currentStoreId === meta.toStoreId;

                  const isSkuVerified = verifiedChallanIds.includes(t.id);

                  return (
                    <tr key={t.id} className="hover:bg-stone-50/70 align-top">
                      <td className="py-3.5 px-4 font-mono font-bold text-stone-900">
                        {meta.challanNo}
                      </td>

                      <td className="py-3.5 px-4">
                        <p className="font-mono text-[11px] text-stone-500">
                          {meta.sku}
                        </p>
                        <p className="font-semibold text-stone-900 text-[13px] mt-0.5">
                          {meta.styleName}
                        </p>
                      </td>

                      <td className="py-3.5 px-4 text-stone-800">
                        <div className="flex items-center gap-1.5 font-medium">
                          <span>{fromName}</span>
                          <ArrowRight className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                          <span>{toName}</span>
                        </div>
                      </td>

                      <td className="py-3.5 px-4 font-bold text-stone-900">
                        {meta.qty}
                      </td>

                      <td className="py-3.5 px-4">
                        <span
                          className={`inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-bold tracking-wide ${
                            meta.workflowStatus === 'RECEIVED'
                              ? 'bg-stone-100 text-stone-800'
                              : meta.workflowStatus === 'DISPATCHED'
                              ? 'bg-sky-100 text-sky-900'
                              : meta.workflowStatus === 'APPROVED'
                              ? 'bg-indigo-100 text-indigo-900'
                              : meta.workflowStatus === 'REJECTED'
                              ? 'bg-red-100 text-red-800'
                              : 'bg-amber-100 text-amber-900'
                          }`}
                        >
                          {meta.workflowStatus}
                        </span>
                      </td>

                      <td className="py-3.5 px-4">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {/* Step 1: Approve / Reject at Destination Store */}
                          {meta.workflowStatus === 'PENDING_APPROVAL' &&
                            canApproveHere && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleApproveChallan(t)}
                                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800"
                                >
                                  <ShieldCheck className="w-3.5 h-3.5" />
                                  Approve
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleRejectChallan(t)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-200 bg-white text-xs font-semibold text-red-700 hover:bg-red-50"
                                >
                                  <XCircle className="w-3.5 h-3.5" />
                                  Reject
                                </button>
                              </>
                            )}

                          {/* Step 2: Dispatch Button on Source Store after Approval */}
                          {meta.workflowStatus === 'APPROVED' &&
                            canDispatchHere && (
                              <button
                                type="button"
                                onClick={() => handleDispatchChallan(t)}
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700"
                              >
                                <Send className="w-3.5 h-3.5" />
                                Dispatch
                              </button>
                            )}

                          {/* Step 3: Scan Product & Confirm Receipt on Destination Store */}
                          {meta.workflowStatus === 'DISPATCHED' &&
                            canReceiveHere && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleConfirmReceipt(t)}
                                  disabled={!isSkuVerified}
                                  className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold ${
                                    isSkuVerified
                                      ? 'bg-[#1C1B1A] text-white hover:bg-stone-800'
                                      : 'bg-stone-200 text-stone-500 cursor-not-allowed'
                                  }`}
                                >
                                  <PackageCheck className="w-3.5 h-3.5" />
                                  Confirm Receipt
                                </button>

                                <button
                                  type="button"
                                  onClick={() => {
                                    setScanModalChallanId(t.id);
                                    setScanCodeInput('');
                                    setScanError('');
                                  }}
                                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-stone-200 bg-white text-xs font-semibold text-stone-800 hover:bg-stone-50"
                                >
                                  <ScanLine className="w-3.5 h-3.5 text-[#9A7838]" />
                                  {isSkuVerified ? 'SKU Verified' : 'Scan Product'}
                                </button>
                              </>
                            )}

                          <button
                            type="button"
                            onClick={() => setViewingChallanId(t.id)}
                            className="px-2.5 py-1.5 rounded-lg border border-stone-200 bg-white text-xs font-medium text-stone-800 hover:bg-stone-50"
                          >
                            View Challan
                          </button>

                          {meta.workflowStatus === 'RECEIVED' && (
                            <button
                              type="button"
                              onClick={() => handleDownloadPdf(t)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-stone-200 bg-white text-xs font-medium text-stone-800 hover:bg-stone-50"
                            >
                              <FileDown className="w-3.5 h-3.5" />
                              Challan PDF
                            </button>
                          )}

                          {meta.workflowStatus !== 'DISPATCHED' && (
                            <button
                              type="button"
                              onClick={() => handleDeleteChallan(t.id)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-200 bg-white text-xs font-medium text-red-600 hover:bg-red-50"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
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

      {/* Store Notifications Feed (Both Source & Destination Store Events) */}
      {storeAlerts.length > 0 && (
        <div className="bg-white border border-stone-200 rounded-xl p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-stone-900 flex items-center gap-2">
              <Bell className="w-4 h-4 text-[#9A7838]" />
              Store Challan Notifications ({storeAlerts.length})
            </h2>
          </div>
          <div className="divide-y divide-stone-100 text-xs">
            {storeAlerts.slice(0, 8).map((n) => (
              <div
                key={n.id}
                className="py-2 flex items-start justify-between gap-4"
              >
                <div>
                  <p className="font-semibold text-stone-900">
                    {n.title}{' '}
                    {n.storeId ? (
                      <span className="ml-1.5 px-2 py-0.5 rounded bg-[#FAF7F2] border border-stone-200 font-mono text-[10px] text-stone-700">
                        {getStoreName(n.storeId)}
                      </span>
                    ) : null}
                  </p>
                  <p className="text-stone-600 mt-0.5">{n.message}</p>
                </div>
                <span className="text-[11px] text-stone-400 shrink-0">
                  {n.createdAt}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Scan Product to Confirm Receipt Modal */}
      {activeScanChallan && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white border border-stone-200 rounded-2xl max-w-lg w-full p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-stone-900">
                Scan Product to Confirm Receipt —{' '}
                {getMeta(activeScanChallan).challanNo}
              </h2>
              <button
                type="button"
                onClick={() => setScanModalChallanId(null)}
                className="p-1 rounded-lg text-stone-500 hover:bg-stone-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-stone-600 leading-relaxed">
              Dispatched from{' '}
              <strong className="text-stone-900">
                {getStoreName(getMeta(activeScanChallan).fromStoreId)}
              </strong>{' '}
              to{' '}
              <strong className="text-stone-900">
                {getStoreName(getMeta(activeScanChallan).toStoreId)}
              </strong>{' '}
              ({getMeta(activeScanChallan).qty} ×{' '}
              {getMeta(activeScanChallan).sku} —{' '}
              {getMeta(activeScanChallan).styleName}). Scan or enter the product
              SKU to confirm it matches before enabling receipt.
            </p>

            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={scanCodeInput}
                onChange={(e) => {
                  setScanCodeInput(e.target.value);
                  setScanError('');
                }}
                placeholder={getMeta(activeScanChallan).sku}
                className="flex-1 min-w-44 px-3.5 py-2.5 rounded-xl border-2 border-[#1C1B1A] text-sm font-mono text-stone-900 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => handleVerifyScanSku(activeScanChallan)}
                className="px-4 py-2.5 rounded-xl bg-emerald-700 text-white text-xs font-bold hover:bg-emerald-800"
              >
                Verify Product SKU
              </button>
              <button
                type="button"
                onClick={() => setScanModalChallanId(null)}
                className="px-4 py-2.5 rounded-xl border border-stone-200 bg-white text-xs font-semibold text-stone-800 hover:bg-stone-50"
              >
                Cancel
              </button>
            </div>

            {scanError && (
              <p className="text-xs font-semibold text-red-700">{scanError}</p>
            )}
          </div>
        </div>
      )}

      {/* View Challan Modal */}
      {activeViewChallan && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white border border-stone-200 rounded-2xl max-w-md w-full p-5 space-y-3 shadow-xl">
            <div className="flex items-center justify-between border-b border-stone-100 pb-2.5">
              <h2 className="text-base font-bold text-stone-900">
                Challan Details — {getMeta(activeViewChallan).challanNo}
              </h2>
              <button
                type="button"
                onClick={() => setViewingChallanId(null)}
                className="p-1 rounded-lg text-stone-500 hover:bg-stone-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="text-xs space-y-1.5 text-stone-700">
              <p>
                <strong>Route:</strong>{' '}
                {getStoreName(getMeta(activeViewChallan).fromStoreId)} →{' '}
                {getStoreName(getMeta(activeViewChallan).toStoreId)}
              </p>
              <p>
                <strong>SKU:</strong> {getMeta(activeViewChallan).sku}
              </p>
              <p>
                <strong>Item:</strong> {getMeta(activeViewChallan).styleName}
              </p>
              <p>
                <strong>Quantity:</strong> {getMeta(activeViewChallan).qty}
              </p>
              <p>
                <strong>Status:</strong>{' '}
                {getMeta(activeViewChallan).workflowStatus}
              </p>
              {getMeta(activeViewChallan).notes && (
                <p>
                  <strong>Notes:</strong> {getMeta(activeViewChallan).notes}
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}