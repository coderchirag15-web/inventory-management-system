'use client';

import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Variant } from '@/lib/types';

export function QrTagCard({ variant }: { variant: Variant }) {
  const [qrUrl, setQrUrl] = useState<string>('');

  useEffect(() => {
    QRCode.toDataURL(variant.sku, { width: 140, margin: 1 }).then(setQrUrl);
  }, [variant.sku]);

  return (
    <div className="border border-stone-300 rounded-xl p-4 bg-white flex items-center gap-4 print:break-inside-avoid">
      {qrUrl ? (
        <img src={qrUrl} alt={`QR for ${variant.sku}`} className="w-24 h-24 shrink-0" />
      ) : (
        <div className="w-24 h-24 bg-stone-100 animate-pulse rounded" />
      )}
      <div className="min-w-0">
        <p className="font-serif text-xs uppercase tracking-widest text-[#9A7838]">Amrin Khan</p>
        <p className="font-semibold text-sm text-stone-900 truncate">{variant.styleName}</p>
        <p className="text-xs text-stone-600">
          {variant.color} • Size {variant.size}
        </p>
        <p className="font-mono text-xs font-bold text-stone-900 mt-1">{variant.sku}</p>
        <p className="text-xs font-semibold text-stone-800 mt-0.5">
          MRP ₹{variant.mrp.toLocaleString('en-IN')}
        </p>
      </div>
    </div>
  );
}