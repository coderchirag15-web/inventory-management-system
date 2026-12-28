'use client';

import React, { useEffect, useState } from 'react';
import { Bell } from 'lucide-react';

interface ToastItem {
  id: string;
  title: string;
  message: string;
  storeBadge?: string;
  createdAt?: string;
}

export function TransferToastHost() {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  useEffect(() => {
    const onToast = (event: Event) => {
      const detail = (event as CustomEvent<ToastItem>).detail;
      if (!detail?.id) return;

      setToasts((prev) => [...prev.slice(-2), detail]);

      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== detail.id));
      }, 5000);
    };

    window.addEventListener('transfer-toast', onToast);
    return () => window.removeEventListener('transfer-toast', onToast);
  }, []);

  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed bottom-5 right-5 z-50 flex max-w-md flex-col gap-2.5"
    >
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className="pointer-events-auto flex items-start gap-3 rounded-2xl border border-stone-700/80 bg-[#1c1917] px-4 py-3.5 text-stone-100 shadow-2xl"
        >
          <Bell className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-sm font-semibold text-amber-300">{toast.title}</p>
              {toast.storeBadge ? (
                <span className="rounded-full border border-stone-600 bg-stone-800 px-2 py-0.5 text-[11px] font-medium text-stone-200">
                  {toast.storeBadge}
                </span>
              ) : null}
            </div>
            <p className="mt-1 text-xs leading-relaxed text-stone-200">
              {toast.message}
            </p>
          </div>
        </div>
      ))}
    </div>
  );
}