'use client';

import { use, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowLeft, CheckCircle2, QrCode, ScanLine } from 'lucide-react';
import { useInventory } from '@/lib/mockstore';
import { QrScannerBox } from '@/components/QrScannerBox';

export default function ReceiveTransferPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const router = useRouter();
  const { transfers, variants, stores, refreshFromBackend } = useInventory();

  const transfer = transfers.find((t) => t.id === id || t.challanNo === id);
  const lineItems = useMemo(
    () => (Array.isArray(transfer?.items) ? transfer.items : []),
    [transfer?.items]
  );

  const [scanInput, setScanInput] = useState('');
  const [scanFeedback, setScanFeedback] = useState<{ ok: boolean; msg: string } | null>(null);
  const [scannedCounts, setScannedCounts] = useState<Record<string, number>>({});
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!transfer || lineItems.length === 0) return;
    setScannedCounts((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const item of lineItems) {
        if (next[item.variantId] === undefined) {
          next[item.variantId] = 0;
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [transfer, lineItems]);

  if (!transfer) {
    return (
      <div className="p-6 text-sm text-stone-600">
        Loading challan details...
      </div>
    );
  }

  const fromStore = stores.find((s) => s.id === transfer.fromStoreId);
  const toStore = stores.find((s) => s.id === transfer.toStoreId);

  const handleScanCode = (rawCode: string) => {
    const clean = rawCode.trim().toUpperCase();
    if (!clean) return;

    const token = clean.includes('/') ? clean.split('/').pop() ?? clean : clean;

    const matchedLine = lineItems.find((line) => {
      const v = variants.find((x) => x.id === line.variantId);
      const skuMatch = v?.sku.toUpperCase() === token || v?.sku.toUpperCase() === clean;
      const idMatch =
        line.variantId.toUpperCase() === token || line.variantId.toUpperCase() === clean;
      return skuMatch || idMatch;
    });

    if (!matchedLine) {
      setScanFeedback({
        ok: false,
        msg: `Scanned code "${rawCode}" does not belong to Challan #${transfer.challanNo}.`,
      });
      setScanInput('');
      return;
    }

    const currentScanned = scannedCounts[matchedLine.variantId] ?? 0;
    const v = variants.find((x) => x.id === matchedLine.variantId);

    if (currentScanned >= matchedLine.sentQty) {
      setScanFeedback({
        ok: true,
        msg: `All ${matchedLine.sentQty} unit(s) of ${v?.sku ?? matchedLine.variantId} are already scanned.`,
      });
      setScanInput('');
      return;
    }

    const nextCount = currentScanned + 1;
    setScannedCounts((prev) => ({
      ...prev,
      [matchedLine.variantId]: nextCount,
    }));
    setScanFeedback({
      ok: true,
      msg: `Verified ${v?.sku ?? matchedLine.variantId} (${nextCount} of ${matchedLine.sentQty} scanned).`,
    });
    setScanInput('');
  };

  const allItemsScanned =
    lineItems.length > 0 &&
    lineItems.every((line) => (scannedCounts[line.variantId] ?? 0) >= line.sentQty);

  const handleConfirmReceipt = async () => {
    if (!allItemsScanned || submitting) return;
    setSubmitting(true);
    try {
      const verifiedItems = lineItems.map((line) => ({
        variantId: line.variantId,
        sentQty: line.sentQty,
        receivedQty: scannedCounts[line.variantId] ?? 0,
        discrepancyNote: notes[line.variantId] ?? '',
      }));

      const res = await fetch(`/api/transfers/${encodeURIComponent(transfer.id)}/receive`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items: verifiedItems }),
      });

      const raw = await res.text();
      const data = raw ? JSON.parse(raw) : {};
      if (!res.ok) {
        alert(data?.error || 'Failed to confirm receipt.');
        return;
      }

      window.dispatchEvent(new Event('notifications-updated'));
      await refreshFromBackend();
      router.push('/transfers');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-3xl space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <button
            type="button"
            onClick={() => router.back()}
            className="inline-flex items-center gap-1 text-xs font-medium text-stone-500 hover:text-stone-900 mb-1"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to Transfers
          </button>
          <h1 className="text-2xl font-semibold text-stone-900">
            Scan &amp; Confirm Receipt • #{transfer.challanNo}
          </h1>
          <p className="text-sm text-stone-600">
            {fromStore?.name ?? transfer.fromStoreId} → {toStore?.name ?? transfer.toStoreId} • Scan every garment&apos;s QR code or Product ID / SKU to unlock confirmation.
          </p>
        </div>
      </div>

      <div className="bg-white border border-stone-200 rounded-xl p-5 space-y-4">
        <div className="flex items-center gap-2 text-sm font-semibold text-stone-900">
          <ScanLine className="w-4 h-4 text-[#9A7838]" />
          Scan QR Code or Enter SKU / Product ID
        </div>

        <QrScannerBox onScan={(code) => handleScanCode(code)} />

        <div className="flex gap-2">
          <input
            type="text"
            value={scanInput}
            onChange={(e) => setScanInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleScanCode(scanInput);
              }
            }}
            placeholder="Scan QR or type SKU / Product ID (e.g. AK-KURTA-IVR-L)"
            className="flex-1 px-3.5 py-2 rounded-lg border border-stone-300 text-sm font-mono focus:outline-none focus:border-[#1C1B1A]"
          />
          <button
            type="button"
            onClick={() => handleScanCode(scanInput)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1C1B1A] text-[#FAF7F2] text-sm font-medium hover:bg-stone-800"
          >
            <QrCode className="w-4 h-4 text-[#D4AF37]" />
            Verify Item
          </button>
        </div>

        {scanFeedback && (
          <p
            className={`text-xs font-medium px-3 py-2 rounded-lg ${
              scanFeedback.ok
                ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                : 'bg-red-50 text-red-700 border border-red-200'
            }`}
          >
            {scanFeedback.msg}
          </p>
        )}
      </div>

      <div className="bg-white border border-stone-200 rounded-xl divide-y divide-stone-100">
        {lineItems.length === 0 ? (
          <p className="p-5 text-sm text-stone-500">No items attached to this challan.</p>
        ) : (
          lineItems.map((line) => {
            const v = variants.find((x) => x.id === line.variantId);
            const scanned = scannedCounts[line.variantId] ?? 0;
            const isComplete = scanned >= line.sentQty;

            return (
              <div
                key={line.variantId}
                className="p-4 flex flex-wrap items-center justify-between gap-4"
              >
                <div>
                  <p className="text-xs font-mono text-stone-500">
                    {v?.sku ?? line.variantId}
                  </p>
                  <p className="text-sm font-semibold text-stone-900">
                    {v?.styleName ?? 'Garment Variant'}
                  </p>
                  <p className="text-xs text-stone-500 mt-0.5">
                    Product ID: <span className="font-mono">{line.variantId}</span>
                  </p>
                </div>

                <div className="flex items-center gap-3">
                  <input
                    type="text"
                    value={notes[line.variantId] ?? ''}
                    onChange={(e) =>
                      setNotes((prev) => ({ ...prev, [line.variantId]: e.target.value }))
                    }
                    placeholder="Optional remark"
                    className="px-2.5 py-1.5 rounded-lg border border-stone-200 text-xs"
                  />

                  <span
                    className={`px-3 py-1 rounded-full text-xs font-bold ${
                      isComplete
                        ? 'bg-emerald-100 text-emerald-900'
                        : 'bg-amber-100 text-amber-900'
                    }`}
                  >
                    {scanned} / {line.sentQty} Scanned
                  </span>
                </div>
              </div>
            );
          })
        )}
      </div>

      <div className="flex items-center justify-end gap-3">
        <button
          type="button"
          disabled={!allItemsScanned || submitting || transfer.status !== 'IN_TRANSIT'}
          onClick={() => void handleConfirmReceipt()}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#B69352] text-[#1C1B1A] text-sm font-bold hover:opacity-95 disabled:opacity-40 disabled:cursor-not-allowed"
        >
          <CheckCircle2 className="w-4 h-4" />
          {submitting
            ? 'Confirming Receipt...'
            : allItemsScanned
            ? 'Confirm Challan Receipt'
            : 'Scan All Items to Enable Confirm'}
        </button>
      </div>
    </div>
  );
}