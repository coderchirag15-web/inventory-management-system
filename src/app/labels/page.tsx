'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import JsBarcode from 'jsbarcode';
import { Printer, QrCode, Store as StoreIcon } from 'lucide-react';
import { useInventory } from '@/lib/mockstore';
import { Store, Variant } from '@/lib/types';

function formatInr(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(amount);
}

function buildProductQrPayload(
  variant: Variant,
  store: Store | undefined,
  qty: number
): string {
  return [
    'AMRIN KHAN',
    `SKU: ${variant.sku}`,
    `Style: ${variant.styleName}`,
    `Category: ${variant.category}`,
    `Color: ${variant.color} | Size: ${variant.size}`,
    `MRP: ₹${variant.mrp.toLocaleString('en-IN')} (GST ${variant.gstPercent}% • HSN ${variant.hsnCode})`,
    `Store: ${store?.name ?? 'All Stores'} (Available Qty: ${qty})`,
  ].join('\n');
}

function RealQrCode({ payload, alt }: { payload: string; alt: string }) {
  const [dataUrl, setDataUrl] = useState<string>('');

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(payload, {
      errorCorrectionLevel: 'M',
      margin: 1,
      width: 220,
      color: {
        dark: '#1C1B1A',
        light: '#FFFFFF',
      },
    })
      .then((url) => {
        if (active) setDataUrl(url);
      })
      .catch(() => {
        if (active) setDataUrl('');
      });

    return () => {
      active = false;
    };
  }, [payload]);

  if (!dataUrl) {
    return (
      <div className="w-24 h-24 rounded-lg border border-stone-200 bg-stone-50 shrink-0" />
    );
  }

  return (
    <img
      src={dataUrl}
      alt={alt}
      className="w-24 h-24 rounded-lg border border-stone-200 bg-white p-1 shrink-0 object-contain"
    />
  );
}

function RealCode128Barcode({ sku }: { sku: string }) {
  const svgRef = useRef<SVGSVGElement | null>(null);

  useEffect(() => {
    if (!svgRef.current || !sku) return;
    try {
      JsBarcode(svgRef.current, sku, {
        format: 'CODE128',
        lineColor: '#1C1B1A',
        background: '#FFFFFF',
        width: 1.4,
        height: 32,
        displayValue: true,
        font: 'monospace',
        fontSize: 10,
        textMargin: 2,
        margin: 2,
      });
    } catch {
      // Fallback if SKU contains unsupported characters
    }
  }, [sku]);

  return (
    <div className="w-full overflow-hidden flex justify-start pt-1.5 border-t border-stone-100">
      <svg ref={svgRef} className="max-w-full h-11" />
    </div>
  );
}

export default function QrLabelsPage() {
  const { stores, variants, balances } = useInventory();
  const [selectedStoreId, setSelectedStoreId] = useState<string>(
    stores[0]?.id ?? 'store-mum'
  );
  const [showZeroStock, setShowZeroStock] = useState<boolean>(false);

  const activeStore =
    stores.find((s) => s.id === selectedStoreId) ?? stores[0];

  const storeLabels = useMemo(() => {
    return variants
      .map((variant) => {
        const bal = balances.find(
          (b) => b.storeId === activeStore?.id && b.variantId === variant.id
        );
        const qty = Number(bal?.availableQty) || 0;
        return { variant, qty };
      })
      .filter(({ qty }) => (showZeroStock ? true : qty > 0));
  }, [variants, balances, activeStore?.id, showZeroStock]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 print:hidden">
        <div>
          <h1 className="text-2xl font-semibold text-stone-900">
            QR &amp; Barcode Hang-Tag Generator
          </h1>
          <p className="text-sm text-stone-600">
            Click a store below to generate scannable ISO QR codes (full product details) and Code 128 barcodes (SKU).
          </p>
        </div>

        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#1C1B1A] text-[#FAF7F2] text-sm font-medium hover:bg-stone-800"
        >
          <Printer className="w-4 h-4 text-[#D4AF37]" />
          Print Label Sheet
        </button>
      </div>

      {/* Single-Click Store Selector */}
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div className="flex flex-wrap items-center gap-2">
          {stores.map((store) => {
            const isSelected = store.id === activeStore?.id;
            const storeUnits = balances
              .filter((b) => b.storeId === store.id)
              .reduce((sum, b) => sum + (Number(b.availableQty) || 0), 0);

            return (
              <button
                key={store.id}
                type="button"
                onClick={() => setSelectedStoreId(store.id)}
                className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold border transition-colors ${
                  isSelected
                    ? 'bg-[#1C1B1A] text-[#FAF7F2] border-[#1C1B1A]'
                    : 'bg-white text-stone-800 border-stone-200 hover:bg-[#FAF7F2]'
                }`}
              >
                <StoreIcon
                  className={`w-4 h-4 ${
                    isSelected ? 'text-[#D4AF37]' : 'text-[#9A7838]'
                  }`}
                />
                <span>{store.name}</span>
                <span
                  className={`text-xs px-2 py-0.5 rounded-full font-mono ${
                    isSelected
                      ? 'bg-stone-800 text-[#D4AF37]'
                      : 'bg-[#FAF7F2] text-stone-600'
                  }`}
                >
                  {storeUnits}
                </span>
              </button>
            );
          })}
        </div>

        <label className="inline-flex items-center gap-2 text-xs font-medium text-stone-600 cursor-pointer">
          <input
            type="checkbox"
            checked={showZeroStock}
            onChange={(e) => setShowZeroStock(e.target.checked)}
            className="rounded border-stone-300"
          />
          Include 0-stock SKUs
        </label>
      </div>

      {activeStore && (
        <div className="flex items-center justify-between px-4 py-3 rounded-xl bg-[#FAF7F2] border border-stone-200">
          <div className="flex items-center gap-2 text-sm font-semibold text-stone-900">
            <QrCode className="w-4 h-4 text-[#9A7838]" />
            <span>{activeStore.name}</span>
            <span className="text-stone-400">•</span>
            <span className="text-xs font-normal text-stone-600">
              {storeLabels.length} scannable tag(s) ready
            </span>
          </div>
          <span className="text-xs font-mono text-stone-500">
            {activeStore.city}
          </span>
        </div>
      )}

      {/* Scannable QR + Barcode Hang-Tags Grid */}
      {storeLabels.length === 0 ? (
        <div className="bg-white border border-stone-200 rounded-xl p-8 text-center text-sm text-stone-500">
          No stocked garments in {activeStore?.name ?? 'this store'}. Enable
          &ldquo;Include 0-stock SKUs&rdquo; to view all variants.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {storeLabels.map(({ variant, qty }) => {
            const qrPayload = buildProductQrPayload(variant, activeStore, qty);

            return (
              <div
                key={`${activeStore?.id}-${variant.id}`}
                className="bg-white border border-stone-200 rounded-xl p-4 space-y-3 break-inside-avoid"
              >
                <div className="flex items-start gap-3.5">
                  <RealQrCode
                    payload={qrPayload}
                    alt={`QR code for ${variant.sku}`}
                  />

                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[10px] font-bold uppercase tracking-widest text-[#9A7838] truncate">
                        Amrin Khan • {activeStore?.city}
                      </p>
                      <span className="text-[11px] font-mono font-semibold px-2 py-0.5 rounded bg-[#FAF7F2] border border-stone-200 text-stone-800 shrink-0">
                        Qty: {qty}
                      </span>
                    </div>

                    <p className="text-sm font-bold text-stone-900 truncate">
                      {variant.styleName}
                    </p>

                    <p className="text-xs text-stone-600 truncate">
                      {variant.color} • Size {variant.size} • {variant.category}
                    </p>

                    <p className="text-xs text-stone-500">
                      HSN {variant.hsnCode} • GST {variant.gstPercent}%
                    </p>

                    <p className="text-sm font-bold text-stone-900 pt-0.5">
                      MRP {formatInr(variant.mrp)}
                    </p>
                  </div>
                </div>

                {/* Scannable Code 128 Barcode */}
                <RealCode128Barcode sku={variant.sku} />
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}