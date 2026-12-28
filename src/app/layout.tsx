import { Suspense } from 'react';
import type { Metadata } from 'next';
import './globals.css';
import { Sidebar } from '@/components/Sidebar';
import { InventoryProvider } from '@/lib/mockStore';
import { TransferToastHost } from '@/components/TransferToastHost';

export const metadata: Metadata = {
  title: 'Amrin Khan • Retail Inventory',
  description: 'Multi-store retail inventory & GST challan system',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className="bg-[#FAF7F2] text-stone-900 antialiased">
        <InventoryProvider>
          <div className="flex min-h-screen">
            <Suspense fallback={<aside className="w-64 min-h-screen border-r border-stone-200 bg-white p-4 shrink-0 print:hidden" />}>
              <Sidebar />
            </Suspense>
            <main className="flex-1 p-6 overflow-x-auto">
              <Suspense fallback={<div className="p-6 text-sm text-stone-500">Loading...</div>}>
                {children}
              </Suspense>
            </main>
          </div>
          <TransferToastHost />
        </InventoryProvider>
      </body>
    </html>
  );
}