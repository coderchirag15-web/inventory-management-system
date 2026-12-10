'use client';

import { useState } from 'react';
import { FileSpreadsheet, Upload } from 'lucide-react';
import { useInventory } from '@/lib/mockstore';

export default function CatalogImportPage() {
  const { refreshFromBackend } = useInventory();
  const [csvText, setCsvText] = useState(
    'sku,styleName,category,color,size,mrp,hsnCode,gstPercent,storeId,qty\nAK-SAR-EMR-FREE,Banarasi Silk Saree,Couture,Emerald Green,FREE,32500,5007,5,mumbai,4'
  );
  const [status, setStatus] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleImport = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatus('');
    setSubmitting(true);

    try {
      const lines = csvText
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);

      if (lines.length < 2) {
        setStatus('Add a header row and at least one SKU row.');
        setSubmitting(false);
        return;
      }

      const headers = lines[0].split(',').map((h) => h.trim());
      const rows = lines.slice(1).map((line) => {
        const cols = line.split(',').map((c) => c.trim());
        const record: Record<string, string> = {};
        headers.forEach((h, idx) => {
          record[h] = cols[idx] ?? '';
        });
        return {
          sku: record.sku?.toUpperCase() || '',
          styleName: record.styleName || 'Untitled Style',
          category: record.category || 'Pret',
          color: record.color || 'Standard',
          size: record.size || 'M',
          mrp: Number(record.mrp || 0),
          hsnCode: record.hsnCode || '6204',
          gstPercent: Number(record.gstPercent || 12),
          storeId: record.storeId || 'mumbai',
          qty: Number(record.qty || 0),
        };
      });

      const res = await fetch('/api/catalog/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rows }),
      });

      const data = await res.json();
      if (!res.ok) {
        setStatus(data.error || 'Import failed.');
      } else {
        setStatus(`Imported ${rows.length} SKU row(s) successfully.`);
        if (refreshFromBackend) void refreshFromBackend();
      }
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Unable to parse CSV.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-widest text-[#9A7838]">
          Bulk Onboarding
        </p>
        <h1 className="text-2xl font-bold text-stone-900">CSV Catalog & Opening Stock Import</h1>
        <p className="text-sm text-stone-600 mt-1">
          Paste CSV rows to create new garment variants and load initial store balances.
        </p>
      </div>

      <form
        onSubmit={handleImport}
        className="bg-white border border-stone-200 rounded-xl p-5 space-y-4"
      >
        <div className="flex items-center gap-2 text-sm font-semibold text-stone-900">
          <FileSpreadsheet className="w-4 h-4 text-[#9A7838]" />
          <span>CSV Payload</span>
        </div>

        <textarea
          rows={8}
          value={csvText}
          onChange={(e) => setCsvText(e.target.value)}
          className="w-full rounded-lg border border-stone-300 p-3 font-mono text-xs focus:outline-none focus:ring-2 focus:ring-[#B69352]"
        />

        {status && (
          <p className="text-xs font-medium text-stone-800 bg-[#FAF7F2] border border-stone-200 rounded-lg px-3 py-2">
            {status}
          </p>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#1C1B1A] text-[#FAF7F2] text-sm font-medium hover:bg-stone-800 disabled:opacity-50"
        >
          <Upload className="w-4 h-4" />
          {submitting ? 'Importing...' : 'Import SKUs'}
        </button>
      </form>
    </div>
  );
}