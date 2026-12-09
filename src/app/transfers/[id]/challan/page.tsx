'use client';

import { useParams, useRouter } from 'next/navigation';
import { useInventory } from '@/lib/mockStore';

export default function TransferChallanPrintPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { transfers, stores, variants } = useInventory();

  const transfer = transfers.find(
    (t) => t.id === params.id || t.challanNo === params.id
  );

  if (!transfer) {
    return (
      <div className="space-y-3 p-6">
        <p className="text-sm text-stone-600">Transfer challan not found.</p>
        <button
          type="button"
          onClick={() => router.push('/transfers')}
          className="rounded-lg border border-stone-300 px-3 py-1.5 text-sm"
        >
          Back to Transfers
        </button>
      </div>
    );
  }

  const fromStore = stores.find((s) => s.id === transfer.fromStoreId);
  const toStore = stores.find((s) => s.id === transfer.toStoreId);

  const enrichedLines = transfer.items.map((item) => {
    const variant = variants.find((v) => v.id === item.variantId);
    const mrp = variant?.mrp ?? 0;
    const lineValue = mrp * item.sentQty;
    return {
      ...item,
      sku: variant?.sku ?? item.variantId,
      styleName: variant?.styleName ?? 'Garment',
      color: variant?.color ?? '-',
      size: variant?.size ?? '-',
      hsnCode: variant?.hsnCode ?? '6204',
      gstPercent: variant?.gstPercent ?? 12,
      mrp,
      lineValue,
    };
  });

  const totalUnits = enrichedLines.reduce((sum, l) => sum + l.sentQty, 0);
  const totalValue = enrichedLines.reduce((sum, l) => sum + l.lineValue, 0);

  return (
    <div className="mx-auto max-w-4xl space-y-6 bg-white p-6 text-stone-900 print:max-w-none print:p-0">
      <div className="flex items-center justify-between border-b border-stone-200 pb-4 print:hidden">
        <button
          type="button"
          onClick={() => router.push('/transfers')}
          className="rounded-lg border border-stone-300 px-3 py-1.5 text-sm font-medium text-stone-700 hover:bg-stone-50"
        >
          ← Back to Transfers
        </button>
        <button
          type="button"
          onClick={() => window.print()}
          className="rounded-lg bg-stone-900 px-4 py-2 text-sm font-medium text-white hover:bg-stone-800"
        >
          Print Challan (A4)
        </button>
      </div>

      <div className="rounded-xl border border-stone-300 p-6 print:rounded-none print:border-stone-400">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-stone-300 pb-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-stone-500">
              Amrin Khan • Inter-Store Stock Transfer Challan
            </p>
            <h1 className="mt-1 text-2xl font-bold text-stone-900">
              Challan #{transfer.challanNo}
            </h1>
            <p className="mt-1 text-xs text-stone-600">
              Status: <span className="font-semibold">{transfer.status}</span> • Dispatched:{' '}
              {transfer.dispatchedAt}
            </p>
          </div>
          <div className="text-right text-xs text-stone-600">
            <p className="font-semibold text-stone-900">Courier / Carrier</p>
            <p>{transfer.carrier || 'Blue Dart Express'}</p>
            <p className="mt-1">Internal Stock Movement (Not for Retail Sale)</p>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 print:grid-cols-2">
          <div className="rounded-lg border border-stone-200 p-3">
            <p className="text-xs font-semibold uppercase text-stone-500">Dispatching Store (From)</p>
            <p className="mt-1 font-semibold text-stone-900">
              {fromStore?.name ?? transfer.fromStoreId}
            </p>
            <p className="text-xs text-stone-600">{fromStore?.city ?? ''}</p>
          </div>
          <div className="rounded-lg border border-stone-200 p-3">
            <p className="text-xs font-semibold uppercase text-stone-500">Receiving Store (To)</p>
            <p className="mt-1 font-semibold text-stone-900">
              {toStore?.name ?? transfer.toStoreId}
            </p>
            <p className="text-xs text-stone-600">{toStore?.city ?? ''}</p>
          </div>
        </div>

        <table className="mt-6 w-full border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-stone-300 bg-stone-100 text-stone-700">
              <th className="p-2">#</th>
              <th className="p-2">SKU</th>
              <th className="p-2">Style / Color / Size</th>
              <th className="p-2">HSN</th>
              <th className="p-2 text-right">MRP (₹)</th>
              <th className="p-2 text-right">Sent Qty</th>
              <th className="p-2 text-right">Recv Qty</th>
              <th className="p-2 text-right">Value (₹)</th>
            </tr>
          </thead>
          <tbody>
            {enrichedLines.map((line, index) => (
              <tr
                key={line.variantId}
                className="break-inside-avoid border-b border-stone-200"
              >
                <td className="p-2">{index + 1}</td>
                <td className="p-2 font-mono font-medium">{line.sku}</td>
                <td className="p-2">
                  {line.styleName} ({line.color}, {line.size})
                </td>
                <td className="p-2">{line.hsnCode}</td>
                <td className="p-2 text-right">{line.mrp.toLocaleString('en-IN')}</td>
                <td className="p-2 text-right font-semibold">{line.sentQty}</td>
                <td className="p-2 text-right">
                  {transfer.status === 'RECEIVED' ? line.receivedQty : '____'}
                </td>
                <td className="p-2 text-right">{line.lineValue.toLocaleString('en-IN')}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t-2 border-stone-400 font-semibold">
              <td colSpan={5} className="p-2 text-right">
                Total Dispatched
              </td>
              <td className="p-2 text-right">{totalUnits} pcs</td>
              <td className="p-2" />
              <td className="p-2 text-right">₹{totalValue.toLocaleString('en-IN')}</td>
            </tr>
          </tfoot>
        </table>

        <div className="mt-10 grid grid-cols-3 gap-6 pt-6 text-xs text-stone-600">
          <div className="border-t border-stone-400 pt-2">
            Dispatched By (Store Manager)
          </div>
          <div className="border-t border-stone-400 pt-2">
            Courier Handover Signature
          </div>
          <div className="border-t border-stone-400 pt-2">
            Received & Verified By (Destination Store)
          </div>
        </div>
      </div>
    </div>
  );
}