'use client';

import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { CheckCircle2 } from 'lucide-react';
import { QrScannerBox } from '@/components/QrScannerBox';
import { useInventory } from '@/lib/mockStore';
import { TransferItem } from '@/lib/types';

export default function ReceiveTransferPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { transfers, variants, stores, receiveTransfer } = useInventory();

  const challan = transfers.find((t) => t.id === params.id);
  const [items, setItems] = useState<TransferItem[]>([]);
  const [scanNotice, setScanNotice] = useState('');

  useEffect(() => {
    if (challan) {
      setItems(
        challan.items.map((i) => ({
          ...i,
          receivedQty: challan.status === 'RECEIVED' ? i.receivedQty : i.sentQty,
        }))
      );
    }
  }, [challan]);

  if (!challan) {
    return <p className="text-sm text-stone-600">Transfer challan not found.</p>;
  }

  const fromStore = stores.find((s) => s.id === challan.fromStoreId)?.name;
  const toStore = stores.find((s) => s.id === challan.toStoreId)?.name;

  const handleScanVerify = (rawSku: string) => {
    const sku = rawSku.trim().toUpperCase();
    const variant = variants.find((v) => v.sku.toUpperCase() === sku);
    if (!variant) {
      setScanNotice(`SKU ${sku} is not in this challan.`);
      return;
    }
    const targetLine = items.find((i) => i.variantId === variant.id);
    if (!targetLine) {
      setScanNotice(`${sku} is not listed on Challan #${challan.challanNo}.`);
      return;
    }
    setScanNotice(`Verified ${sku} (Expected ${targetLine.sentQty}). Adjust received qty below if needed.`);
  };

  const updateReceivedQty = (variantId: string, qty: number) => {
    setItems((prev) =>
      prev.map((i) =>
        i.variantId === variantId ? { ...i, receivedQty: Math.max(0, qty) } : i
      )
    );
  };

  const updateNote = (variantId: string, note: string) => {
    setItems((prev) =>
      prev.map((i) => (i.variantId === variantId ? { ...i, discrepancyNote: note } : i))
    );
  };

  const handleConfirm = () => {
    receiveTransfer(challan.id, items);
    router.push('/notifications');
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-2xl font-semibold text-stone-900">
          Verify & Receive Challan #{challan.challanNo}
        </h1>
        <p className="text-sm text-stone-600">
          {fromStore} → {toStore} • Confirming receipt updates {toStore} stock and alerts Owner/Admin.
        </p>
      </div>

      {challan.status === 'IN_TRANSIT' && (
        <QrScannerBox
          onScan={handleScanVerify}
          placeholder="Scan arriving garment SKU to verify against challan"
        />
      )}

      {scanNotice && (
        <div className="bg-amber-50 border border-amber-200 text-amber-900 rounded-xl p-3 text-xs font-medium">
          {scanNotice}
        </div>
      )}

      <div className="bg-white border border-stone-200 rounded-xl overflow-hidden divide-y divide-stone-100">
        {items.map((item) => {
          const v = variants.find((vr) => vr.id === item.variantId);
          return (
            <div
              key={item.variantId}
              className="p-5 flex flex-wrap items-center justify-between gap-4 text-sm"
            >
              <div>
                <p className="font-mono text-xs font-bold text-stone-900">{v?.sku}</p>
                <p className="font-medium text-stone-800">
                  {v?.styleName} • {v?.color} ({v?.size})
                </p>
                <p className="text-xs text-stone-500">Dispatched Qty: {item.sentQty}</p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <label className="text-xs text-stone-600">
                  Received Qty:
                  <input
                    type="number"
                    min={0}
                    max={item.sentQty}
                    disabled={challan.status === 'RECEIVED'}
                    value={item.receivedQty}
                    onChange={(e) => updateReceivedQty(item.variantId, Number(e.target.value))}
                    className="ml-2 w-20 border border-stone-300 rounded-lg px-2.5 py-1.5 text-sm font-semibold text-right disabled:bg-stone-100"
                  />
                </label>

                <input
                  type="text"
                  disabled={challan.status === 'RECEIVED'}
                  placeholder="Missing / damage note (optional)"
                  value={item.discrepancyNote ?? ''}
                  onChange={(e) => updateNote(item.variantId, e.target.value)}
                  className="border border-stone-300 rounded-lg px-3 py-1.5 text-xs w-56 disabled:bg-stone-100"
                />
              </div>
            </div>
          );
        })}
      </div>

      {challan.status === 'IN_TRANSIT' ? (
        <div className="flex justify-end">
          <button
            type="button"
            onClick={handleConfirm}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#1C1B1A] text-[#FAF7F2] text-sm font-semibold hover:bg-stone-800"
          >
            <CheckCircle2 className="w-4 h-4 text-[#D4AF37]" />
            Confirm Receipt & Notify Owner/Admin
          </button>
        </div>
      ) : (
        <p className="text-sm font-semibold text-emerald-800">
          This challan was already received on {challan.receivedAt}.
        </p>
      )}
    </div>
  );
}