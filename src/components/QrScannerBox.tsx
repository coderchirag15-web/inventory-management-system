'use client';

import { useEffect, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import { Camera, Keyboard, ScanLine, StopCircle } from 'lucide-react';
import { useInventory } from '@/lib/mockstore';

interface QrScannerBoxProps {
  onScan: (sku: string) => void;
  placeholder?: string;
}

export function extractSkuFromScan(rawScan: string): string {
  const text = rawScan.trim();
  const skuLine = text
    .split(/\r?\n/)
    .find((line) => line.trim().toUpperCase().startsWith('SKU:'));
  if (skuLine) {
    return skuLine.replace(/^SKU:\s*/i, '').trim().toUpperCase();
  }
  return text.toUpperCase();
}

export function QrScannerBox({
  onScan,
  placeholder = 'Scan or type SKU (e.g. AK-LEH-RED-M) and press Enter',
}: QrScannerBoxProps) {
  const { variants } = useInventory();
  const [manualSku, setManualSku] = useState('');
  const [cameraActive, setCameraActive] = useState(false);
  const [camError, setCamError] = useState('');
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const runningRef = useRef(false);
  const containerId = 'amrin-khan-qr-reader';

  const stopCamera = async () => {
    if (scannerRef.current && runningRef.current) {
      runningRef.current = false;
      try {
        await scannerRef.current.stop();
        scannerRef.current.clear();
      } catch {
        // Ignore cleanup errors on unmount
      }
    }
    scannerRef.current = null;
    setCameraActive(false);
  };

  const startCamera = async () => {
    setCamError('');
    setCameraActive(true);
    setTimeout(async () => {
      try {
        const html5Qr = new Html5Qrcode(containerId);
        scannerRef.current = html5Qr;
        await html5Qr.start(
          { facingMode: 'environment' },
          { fps: 10, qrbox: { width: 220, height: 220 } },
          (decodedText) => {
            const cleanSku = extractSkuFromScan(decodedText);
            if (!cleanSku) return;
            onScan(cleanSku);
            void stopCamera();
          },
          () => {
            // Frame scan miss; keep scanning
          }
        );
        runningRef.current = true;
      } catch {
        setCamError('Camera unavailable or permission denied. Use handheld input or quick-select below.');
        setCameraActive(false);
      }
    }, 80);
  };

  useEffect(() => {
    return () => {
      void stopCamera();
    };
  }, []);

  const triggerManualLookup = () => {
    const cleanSku = extractSkuFromScan(manualSku);
    if (!cleanSku) return;
    onScan(cleanSku);
    setManualSku('');
  };

  return (
    <div className="bg-white border border-stone-200 rounded-xl p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm font-semibold text-stone-900">
          <ScanLine className="w-4 h-4 text-[#9A7838]" />
          <span>QR / Barcode Input</span>
        </div>

        {!cameraActive ? (
          <button
            type="button"
            onClick={startCamera}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-stone-300 bg-[#FAF7F2] text-xs font-semibold text-stone-800 hover:bg-stone-100"
          >
            <Camera className="w-3.5 h-3.5 text-[#9A7838]" />
            Use Camera
          </button>
        ) : (
          <button
            type="button"
            onClick={stopCamera}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-600 text-white text-xs font-semibold hover:bg-red-700"
          >
            <StopCircle className="w-3.5 h-3.5" />
            Stop Camera
          </button>
        )}
      </div>

      {cameraActive && (
        <div className="rounded-lg overflow-hidden border border-stone-200 bg-stone-950">
          <div id={containerId} className="w-full" />
        </div>
      )}

      {camError && <p className="text-xs text-amber-800 bg-amber-50 p-2.5 rounded-lg">{camError}</p>}

      <div className="flex gap-2">
        <div className="relative flex-1">
          <Keyboard className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={manualSku}
            onChange={(e) => setManualSku(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                e.stopPropagation();
                triggerManualLookup();
              }
            }}
            placeholder={placeholder}
            className="w-full pl-9 pr-3 py-2 rounded-lg border border-stone-300 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-[#B69352]"
          />
        </div>
        <button
          type="button"
          onClick={triggerManualLookup}
          className="px-4 py-2 rounded-lg bg-[#1C1B1A] text-[#FAF7F2] text-sm font-medium hover:bg-stone-800"
        >
          Lookup / Add
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-1.5 pt-1">
        <span className="text-[11px] text-stone-500 mr-1">Test SKUs:</span>
        {variants.slice(0, 4).map((v) => (
          <button
            key={v.id}
            type="button"
            onClick={() => onScan(extractSkuFromScan(v.sku))}
            className="px-2 py-0.5 rounded bg-[#FAF7F2] border border-stone-200 font-mono text-[11px] text-stone-700 hover:border-[#B69352]"
          >
            {v.sku}
          </button>
        ))}
      </div>
    </div>
  );
}