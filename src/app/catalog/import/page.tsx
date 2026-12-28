'use client';

import React, { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  CheckCircle2,
  FileSpreadsheet,
  FileText,
  Upload,
} from 'lucide-react';
import { ImportVariantRow, useInventory } from '@/lib/mockStore';

const SAMPLE_CSV = `sku,styleName,category,color,size,mrp,hsnCode,gstPercent,storeId,qty
AK-SAR-EMR-FREE,Banarasi Silk Saree,Couture,Emerald Green,FREE,32500,5007,12,mumbai,4
AK-LEH-GHA-M,Mirror Work Lehenga,Bridal,Maroon,M,54000,6204,12,delhi,3
AK-KUR-PST-L,Chanderi Kurta Set,Pret,Pastel Pink,L,12800,6206,12,vadodara,6`;

function normalizeHeader(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/\(.*?\)/g, '')
    .replace(/[₹$]/g, '')
    .replace(/[^a-z0-9]/g, '')
    .trim();
}

function normalizeStoreId(rawStore: string): string {
  const s = (rawStore || '').trim().toLowerCase();
  if (!s) return 'store-mum';
  if (s === 'store-mum' || s.includes('mum') || s.includes('bombay')) return 'store-mum';
  if (s === 'store-del' || s.includes('del') || s.includes('noida')) return 'store-del';
  if (s === 'store-vad' || s.includes('vad') || s.includes('baroda')) return 'store-vad';
  return rawStore.trim();
}

function splitCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (ch === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

function parseNumber(raw: string | undefined, fallback = NaN): number {
  if (!raw) return fallback;
  const cleaned = raw.replace(/[₹$,\s]/g, '').trim();
  if (!cleaned) return fallback;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : fallback;
}

function parseCsvText(csvText: string): {
  rows: ImportVariantRow[];
  errors: string[];
} {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length === 0) {
    return { rows: [], errors: ['Paste CSV rows or upload a .csv file first.'] };
  }

  const firstCells = splitCsvLine(lines[0]);
  const normalizedHeaders = firstCells.map(normalizeHeader);

  const hasHeader = normalizedHeaders.some((h) =>
    ['sku', 'stylename', 'producttitle', 'mrp', 'price', 'qty', 'quantity'].includes(h)
  );

  const findCol = (aliases: string[]) =>
    normalizedHeaders.findIndex((h) => aliases.includes(h));

  const idxSku = hasHeader ? findCol(['sku']) : 0;
  const idxStyle = hasHeader
    ? findCol(['stylename', 'producttitle', 'title', 'style', 'name'])
    : 1;
  const idxCategory = hasHeader ? findCol(['category', 'cat']) : 2;
  const idxColor = hasHeader ? findCol(['color', 'colour']) : 3;
  const idxSize = hasHeader ? findCol(['size']) : 4;
  const idxMrp = hasHeader ? findCol(['mrp', 'price', 'rate']) : 5;
  const idxHsn = hasHeader ? findCol(['hsncode', 'hsn']) : 6;
  const idxGst = hasHeader ? findCol(['gstpercent', 'gst']) : 7;
  const idxStore = hasHeader
    ? findCol(['storeid', 'store', 'branch'])
    : firstCells.length <= 7
    ? 3
    : 8;
  const idxQty = hasHeader
    ? findCol(['qty', 'quantity', 'stock', 'availableqty'])
    : firstCells.length <= 7
    ? 5
    : 9;

  const dataLines = hasHeader ? lines.slice(1) : lines;
  if (dataLines.length === 0) {
    return { rows: [], errors: ['No data rows found below the CSV header.'] };
  }

  const rows: ImportVariantRow[] = [];
  const errors: string[] = [];

  dataLines.forEach((line, idx) => {
    const lineNum = hasHeader ? idx + 2 : idx + 1;
    const cols = splitCsvLine(line);

    const sku = (cols[idxSku >= 0 ? idxSku : 0] ?? '').toUpperCase();
    const styleName = (cols[idxStyle >= 0 ? idxStyle : 1] ?? '').trim();
    const category = (cols[idxCategory >= 0 ? idxCategory : 2] || 'Festive').trim();
    const color = (idxColor >= 0 ? cols[idxColor] : 'Standard') || 'Standard';
    const size = ((idxSize >= 0 ? cols[idxSize] : 'FREE') || 'FREE').toUpperCase();

    const rawMrp = idxMrp >= 0 ? cols[idxMrp] : cols[4];
    const mrp = parseNumber(rawMrp, 0);

    const hsnCode = (idxHsn >= 0 ? cols[idxHsn] : '6204') || '6204';
    const gstPercent = parseNumber(idxGst >= 0 ? cols[idxGst] : undefined, 12);

    const rawStore = idxStore >= 0 ? cols[idxStore] : 'store-mum';
    const storeId = normalizeStoreId(rawStore);

    const rawQty = idxQty >= 0 ? cols[idxQty] : '';
    const qty = parseNumber(rawQty, NaN);

    if (!sku) {
      errors.push(`Row ${lineNum}: Missing SKU.`);
      return;
    }
    if (!styleName) {
      errors.push(`Row ${lineNum} (${sku}): Missing styleName.`);
      return;
    }
    if (!Number.isFinite(mrp) || mrp < 0) {
      errors.push(`Row ${lineNum} (${sku}): Invalid MRP "${rawMrp ?? ''}".`);
      return;
    }
    if (!Number.isFinite(qty) || qty < 0) {
      errors.push(`Row ${lineNum} (${sku}): Quantity must be 0 or greater.`);
      return;
    }

    rows.push({
      sku,
      styleName,
      category,
      color,
      size,
      mrp,
      hsnCode,
      gstPercent: Number.isFinite(gstPercent) ? gstPercent : 12,
      storeId,
      qty: Math.floor(qty),
    });
  });

  return { rows, errors };
}

export default function CsvImportPage() {
  const router = useRouter();
  const { stores, importVariants } = useInventory();

  const [csvText, setCsvText] = useState<string>(SAMPLE_CSV);
  const [statusMsg, setStatusMsg] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [importing, setImporting] = useState(false);

  const { rows: parsedRows, errors: parseErrors } = useMemo(
    () => parseCsvText(csvText),
    [csvText]
  );

  const handleFileUpload = async (file?: File) => {
    if (!file) return;
    const text = await file.text();
    setCsvText(text);
    setStatusMsg(null);
  };

  const handleImport = () => {
    setStatusMsg(null);

    if (parseErrors.length > 0) {
      setStatusMsg({
        type: 'error',
        text: parseErrors[0],
      });
      return;
    }

    if (parsedRows.length === 0) {
      setStatusMsg({
        type: 'error',
        text: 'No valid rows to import.',
      });
      return;
    }

    setImporting(true);
    try {
      importVariants(parsedRows);
      setStatusMsg({
        type: 'success',
        text: `Imported ${parsedRows.length} stock row(s) and updated store balances & audit log.`,
      });
      setTimeout(() => {
        router.push('/catalog');
      }, 600);
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="max-w-4xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-widest text-[#9A7838]">
            Bulk Onboarding
          </p>
          <h1 className="text-2xl font-semibold text-stone-900">
            CSV Catalog &amp; Opening Stock Import
          </h1>
          <p className="text-sm text-stone-600">
            Paste CSV rows or upload a CSV file to create garment variants and load store stock.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setCsvText(SAMPLE_CSV);
              setStatusMsg(null);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-stone-300 bg-white text-xs font-semibold text-stone-800 hover:bg-stone-50"
          >
            <FileText className="w-3.5 h-3.5" />
            Load Sample CSV
          </button>

          <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-stone-300 bg-white text-xs font-semibold text-stone-800 hover:bg-stone-50">
            <FileSpreadsheet className="w-3.5 h-3.5 text-[#9A7838]" />
            Upload .CSV File
            <input
              type="file"
              accept=".csv,text/csv"
              className="hidden"
              onChange={(e) => {
                void handleFileUpload(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
          </label>
        </div>
      </div>

      <div className="bg-white border border-stone-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label
            htmlFor="csv-payload"
            className="text-sm font-semibold text-stone-900 flex items-center gap-2"
          >
            <FileText className="w-4 h-4 text-[#9A7838]" />
            CSV Payload
          </label>
          <span className="text-xs text-stone-500">
            Supports 10-col template or 7-col export (<span className="font-mono">SKU,Product Title,Category,Store,Price (₹),Quantity,Status</span>)
          </span>
        </div>

        <textarea
          id="csv-payload"
          rows={7}
          value={csvText}
          onChange={(e) => {
            setCsvText(e.target.value);
            setStatusMsg(null);
          }}
          className="w-full p-3.5 rounded-xl border border-stone-300 font-mono text-xs text-stone-900 focus:outline-none focus:border-[#1C1B1A]"
        />

        {parseErrors.length > 0 && (
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 space-y-1">
            {parseErrors.map((err, i) => (
              <p key={i} className="flex items-center gap-1.5 font-medium">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                {err}
              </p>
            ))}
          </div>
        )}

        {statusMsg && (
          <div
            className={`p-3 rounded-lg border text-xs font-semibold flex items-center gap-2 ${
              statusMsg.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-red-50 border-red-200 text-red-800'
            }`}
          >
            {statusMsg.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            {statusMsg.text}
          </div>
        )}

        <div className="flex items-center justify-between gap-4 pt-1">
          <p className="text-xs text-stone-500">
            {parsedRows.length} valid row(s) ready • Accepts <span className="font-mono">mumbai</span>,{' '}
            <span className="font-mono">delhi</span>, <span className="font-mono">vadodara</span> or full store IDs.
          </p>

          <button
            type="button"
            disabled={importing || parsedRows.length === 0 || parseErrors.length > 0}
            onClick={handleImport}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#1C1B1A] text-[#FAF7F2] text-sm font-semibold hover:bg-stone-800 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <Upload className="w-4 h-4 text-[#D4AF37]" />
            {importing ? 'Importing...' : `Import SKUs (${parsedRows.length})`}
          </button>
        </div>
      </div>

      {/* Live Preview Table */}
      {parsedRows.length > 0 && (
        <div className="bg-white border border-stone-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-stone-200 bg-[#FAF7F2]">
            <h2 className="text-sm font-semibold text-stone-900">
              Import Preview ({parsedRows.length} rows)
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-stone-200 text-stone-600 uppercase">
                  <th className="py-2.5 px-4">SKU</th>
                  <th className="py-2.5 px-4">Style</th>
                  <th className="py-2.5 px-4">Color / Size</th>
                  <th className="py-2.5 px-4 text-right">MRP (₹)</th>
                  <th className="py-2.5 px-4">Store</th>
                  <th className="py-2.5 px-4 text-right">Qty</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {parsedRows.map((r, idx) => {
                  const storeName =
                    stores.find((s) => s.id === r.storeId)?.name ?? r.storeId;
                  return (
                    <tr key={`${r.sku}-${r.storeId}-${idx}`}>
                      <td className="py-2.5 px-4 font-mono font-semibold text-stone-900">
                        {r.sku}
                      </td>
                      <td className="py-2.5 px-4 text-stone-900">{r.styleName}</td>
                      <td className="py-2.5 px-4 text-stone-600">
                        {r.color} • {r.size}
                      </td>
                      <td className="py-2.5 px-4 text-right font-medium text-stone-900">
                        ₹{r.mrp.toLocaleString('en-IN')}
                      </td>
                      <td className="py-2.5 px-4 text-stone-700">{storeName}</td>
                      <td className="py-2.5 px-4 text-right font-bold text-stone-900">
                        +{r.qty}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}