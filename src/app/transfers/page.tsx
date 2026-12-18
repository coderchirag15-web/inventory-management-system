'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  CheckCircle2,
  Eye,
  FileText,
  Plus,
  QrCode,
  Send,
  ShieldCheck,
  Truck,
} from 'lucide-react';
import { useInventory } from '@/lib/mockstore';
import { Role } from '@/lib/types';

function matchesBranch(userStoreId: string | null | undefined, targetStoreId: string) {
  const u = (userStoreId ?? '').toLowerCase();
  const t = (targetStoreId ?? '').toLowerCase();
  if (!u || !t) return false;
  if (u === t) return true;
  if (u.includes('mum') && t.includes('mum')) return true;
  if (u.includes('del') && t.includes('del')) return true;
  if (u.includes('vad') && t.includes('vad')) return true;
  return false;
}

export default function TransfersPage() {
  const { transfers, stores, variants, refreshFromBackend } = useInventory();
  const [me, setMe] = useState<{ role?: Role; storeId?: string | null }>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/me', { cache: 'no-store' })
      .then((res) => res.text())
      .then((raw) => {
        if (!raw) return;
        const data = JSON.parse(raw);
        if (data?.profile) {
          setMe({
            role: data.profile.role,
            storeId: data.profile.storeId ?? null,
          });
        }
      })
      .catch(() => {});
  }, []);

  const handleStageAction = async (transferId: string, action: 'APPROVE' | 'DISPATCH') => {
    setBusyId(transferId);
    try {
      const res = await fetch(`/api/transfers/${encodeURIComponent(transferId)}/stage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      });
      const raw = await res.text();
      const data = raw ? JSON.parse(raw) : {};
      if (!res.ok) {
        alert(data?.error || 'Action failed');
        return;
      }
      window.dispatchEvent(new Event('notifications-updated'));
      await refreshFromBackend();
    } finally {
      setBusyId(null);
    }
  };

  const safeTransfers = Array.isArray(transfers) ? transfers : [];
  const canCreateChallan = me.role === 'OWNER_ADMIN' || me.role === 'STORE_MANAGER';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-stone-900">Inter-Store Transfers</h1>
          <p className="text-sm text-stone-600">
            4-Step Branch Flow: Create Challan → Receiving Store Approves → Sending Store Dispatches → Receiving Store Scans QR / SKU to Confirm.
          </p>
        </div>

        {canCreateChallan && (
          <Link
            href="/transfers/new"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#1C1B1A] text-[#FAF7F2] text-sm font-medium hover:bg-stone-800"
          >
            <Plus className="w-4 h-4 text-[#D4AF37]" />
            New Dispatch Challan
          </Link>
        )}
      </div>

      <div className="space-y-3">
        {safeTransfers.length === 0 ? (
          <div className="bg-white border border-stone-200 rounded-xl p-8 text-center text-sm text-stone-500">
            No inter-store transfers recorded yet. Click{' '}
            <span className="font-semibold text-stone-800">New Dispatch Challan</span> to
            move stock between Vadodara Boutique, Mumbai Studio, and Delhi Studio.
          </div>
        ) : (
          safeTransfers.map((tr) => {
            const items = Array.isArray(tr.items) ? tr.items : [];
            const fromStore = stores.find((s) => s.id === tr.fromStoreId);
            const toStore = stores.find((s) => s.id === tr.toStoreId);
            const totalUnits = items.reduce((sum, i) => sum + (Number(i.sentQty) || 0), 0);

            const isFromVadodara =
              tr.fromStoreId.toLowerCase().includes('vad') ||
              (fromStore?.name ?? '').toLowerCase().includes('vadodara');
            const isToVadodara =
              tr.toStoreId.toLowerCase().includes('vad') ||
              (toStore?.name ?? '').toLowerCase().includes('vadodara');

            const isSenderAuthority = isFromVadodara
              ? me.role === 'OWNER_ADMIN'
              : me.role === 'STORE_MANAGER' && matchesBranch(me.storeId, tr.fromStoreId);

            const isReceiverAuthority = isToVadodara
              ? me.role === 'OWNER_ADMIN'
              : me.role === 'STORE_MANAGER' && matchesBranch(me.storeId, tr.toStoreId);

            const showApproveBtn = tr.status === 'PENDING_APPROVAL' && isReceiverAuthority;
            const showDispatchBtn = tr.status === 'APPROVED_FOR_DISPATCH' && isSenderAuthority;
            const showConfirmScanBtn = tr.status === 'IN_TRANSIT' && isReceiverAuthority;

            return (
              <div
                key={tr.id}
                className="bg-white border border-stone-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4"
              >
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="font-mono font-bold text-stone-900">
                      #{tr.challanNo}
                    </span>

                    {tr.status === 'PENDING_APPROVAL' && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-100 text-amber-900">
                        <ShieldCheck className="w-3.5 h-3.5" />
                        Awaiting {toStore?.name ?? tr.toStoreId} Approval
                      </span>
                    )}

                    {tr.status === 'APPROVED_FOR_DISPATCH' && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-blue-100 text-blue-900">
                        <Send className="w-3.5 h-3.5" />
                        Approved • Ready for {fromStore?.name ?? tr.fromStoreId} Dispatch
                      </span>
                    )}

                    {tr.status === 'IN_TRANSIT' && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-purple-100 text-purple-900">
                        <Truck className="w-3.5 h-3.5" />
                        In Transit • Awaiting QR Scan at {toStore?.name ?? tr.toStoreId}
                      </span>
                    )}

                    {tr.status === 'RECEIVED' && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-900">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Confirmed &amp; Received
                      </span>
                    )}

                    {tr.carrier && (
                      <span className="text-xs text-stone-500">via {tr.carrier}</span>
                    )}

                    {!showApproveBtn &&
                      !showDispatchBtn &&
                      !showConfirmScanBtn &&
                      tr.status !== 'RECEIVED' && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-stone-100 px-2 py-0.5 text-[11px] font-medium text-stone-600">
                          <Eye className="w-3 h-3" />
                          View Only
                        </span>
                      )}
                  </div>

                  <p className="text-sm font-medium text-stone-800">
                    {fromStore?.name ?? tr.fromStoreId} → {toStore?.name ?? tr.toStoreId}{' '}
                    <span className="text-stone-500 font-normal">
                      ({totalUnits} {totalUnits === 1 ? 'piece' : 'pieces'})
                    </span>
                  </p>

                  <div className="flex flex-wrap gap-2 pt-1">
                    {items.map((item) => {
                      const v = variants.find((x) => x.id === item.variantId);
                      return (
                        <span
                          key={item.variantId}
                          className="text-xs px-2 py-0.5 rounded bg-[#FAF7F2] border border-stone-200 font-mono text-stone-700"
                        >
                          {v?.sku ?? item.variantId} × {item.sentQty}
                        </span>
                      );
                    })}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="text-xs text-stone-400 mr-1">
                    {tr.dispatchedAt
                      ? new Date(tr.dispatchedAt).toLocaleString('en-IN')
                      : ''}
                  </span>

                  <Link
                    href={`/transfers/${tr.id}/challan`}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-stone-300 bg-white text-xs font-medium text-stone-800 hover:bg-stone-50"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    A4 Challan
                  </Link>

                  {showApproveBtn && (
                    <button
                      type="button"
                      disabled={busyId === tr.id}
                      onClick={() => void handleStageAction(tr.id, 'APPROVE')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#B69352] text-[#1C1B1A] text-xs font-bold hover:opacity-95 disabled:opacity-50"
                    >
                      <ShieldCheck className="w-3.5 h-3.5" />
                      {busyId === tr.id ? 'Approving...' : 'Approve Challan'}
                    </button>
                  )}

                  {showDispatchBtn && (
                    <button
                      type="button"
                      disabled={busyId === tr.id}
                      onClick={() => void handleStageAction(tr.id, 'DISPATCH')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#1C1B1A] text-[#FAF7F2] text-xs font-bold hover:bg-stone-800 disabled:opacity-50"
                    >
                      <Send className="w-3.5 h-3.5 text-[#D4AF37]" />
                      {busyId === tr.id ? 'Dispatching...' : 'Dispatch Parcel'}
                    </button>
                  )}

                  {showConfirmScanBtn && (
                    <Link
                      href={`/transfers/${tr.id}/receive`}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#B69352] text-[#1C1B1A] text-xs font-bold hover:opacity-95"
                    >
                      <QrCode className="w-3.5 h-3.5" />
                      Scan QR / SKU &amp; Confirm
                    </Link>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}