'use client';

import { Printer } from 'lucide-react';
import { useInventory } from '@/lib/mockStore';
import { QrTagCard } from '@/components/QrTagCard';

export default function LabelsPage() {
  const { variants } = useInventory();

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between print:hidden">
        <div>
          <h1 className="text-2xl font-semibold text-stone-900">QR Hang-Tag Generator</h1>
          <p className="text-sm text-stone-600">
            Print scannable garment tags encoding each variant&apos;s unique SKU.
          </p>
        </div>
        <button
          onClick={() => window.print()}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#1C1B1A] text-[#FAF7F2] text-sm font-medium hover:bg-stone-800"
        >
          <Printer className="w-4 h-4 text-[#D4AF37]" />
          Print Label Sheet
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {variants.map((variant) => (
          <QrTagCard key={variant.id} variant={variant} />
        ))}
      </div>
    </div>
  );
}