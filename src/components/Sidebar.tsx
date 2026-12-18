'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  ArrowLeftRight,
  Bell,
  ClipboardList,
  FileSpreadsheet,
  LayoutDashboard,
  QrCode,
  ScanLine,
  Shirt,
  ShoppingBag,
  Users,
} from 'lucide-react';
import { SidebarUserCard } from './SidebarUserCard';
import { Role } from '@/lib/types';
import { canRoleAccessPath } from '@/lib/rbac';

const AUTH_ROUTES = ['/login', '/signup', '/owner/login'];

const NAV_ITEMS = [
  { href: '/', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/catalog', label: 'Catalog & Stock', icon: Shirt },
  { href: '/catalog/import', label: 'CSV Import', icon: FileSpreadsheet },
  { href: '/labels', label: 'QR Labels', icon: QrCode },
  { href: '/scan', label: 'Scan SKU', icon: ScanLine },
  { href: '/transfers', label: 'Inter-Store Transfers', icon: ArrowLeftRight },
  { href: '/sales', label: 'Counter Sales & Returns', icon: ShoppingBag },
  { href: '/audit', label: 'Stock Audit Log', icon: ClipboardList },
  { href: '/notifications', label: 'Alerts & Notifications', icon: Bell },
  { href: '/team', label: 'Team & Store Roles', icon: Users },
];

function formatStoreLabel(rawStoreId?: string | null): string {
  const clean = (rawStoreId ?? '').trim().toLowerCase();
  if (!clean) return 'Mumbai • Delhi • Vadodara';
  if (clean.includes('mum')) return 'Mumbai Studio';
  if (clean.includes('del')) return 'Delhi Studio';
  if (clean.includes('vad')) return 'Vadodara Boutique';
  return rawStoreId!;
}

export function Sidebar() {
  const pathname = usePathname();
  const [role, setRole] = useState<Role | null>(null);
  const [storeLabel, setStoreLabel] = useState<string>('Mumbai • Delhi • Vadodara');
  const [unreadCount, setUnreadCount] = useState<number>(0);

  const isAuthRoute = AUTH_ROUTES.includes(pathname);

  useEffect(() => {
    if (isAuthRoute) return;

    fetch('/api/me', { cache: 'no-store' })
      .then((res) => res.text())
      .then((raw) => {
        if (!raw) return;
        const data = JSON.parse(raw);
        if (data?.profile?.role) {
          setRole(data.profile.role);
        }
        setStoreLabel(formatStoreLabel(data?.profile?.storeId));
      })
      .catch(() => {});
  }, [isAuthRoute]);

  const fetchUnreadCount = useCallback(async () => {
    if (isAuthRoute) return;
    try {
      const res = await fetch('/api/notifications', { cache: 'no-store' });
      const raw = await res.text();
      const data = raw ? JSON.parse(raw) : {};
      if (res.ok && Array.isArray(data.notifications)) {
        const count = data.notifications.filter(
          (n: { isRead?: boolean }) => !n.isRead
        ).length;
        setUnreadCount(count);
      }
    } catch {
      // Ignore transient polling errors
    }
  }, [isAuthRoute]);

  useEffect(() => {
    if (isAuthRoute) return;

    void fetchUnreadCount();
    const timer = setInterval(() => void fetchUnreadCount(), 10000);
    const onSync = () => void fetchUnreadCount();
    window.addEventListener('notifications-updated', onSync);

    return () => {
      clearInterval(timer);
      window.removeEventListener('notifications-updated', onSync);
    };
  }, [fetchUnreadCount, isAuthRoute, pathname]);

  if (isAuthRoute) {
    return null;
  }

  const visibleItems = role
    ? NAV_ITEMS.filter((item) => canRoleAccessPath(role, item.href))
    : NAV_ITEMS;

  return (
    <aside className="flex flex-col w-64 min-h-screen border-r border-stone-200 bg-white p-4 shrink-0 print:hidden">
      <div className="mb-6 px-2">
        <p className="text-[11px] font-semibold uppercase tracking-widest text-[#9A7838]">
          Amrin Khan
        </p>
        <h1 className="text-lg font-bold text-stone-900">Retail Inventory</h1>
        <p className="text-[11px] text-stone-500 mt-0.5">{storeLabel}</p>
      </div>

      <nav className="flex-1 space-y-1">
        {visibleItems.map(({ href, label, icon: Icon }) => {
         const isActive =
  href === '/'
    ? pathname === '/'
    : href === '/catalog'
    ? pathname === '/catalog'
    : pathname === href || pathname.startsWith(`${href}/`);
          const isNotifications = href === '/notifications';

          return (
            <Link
              key={href}
              href={href}
              className={`flex items-center justify-between gap-2.5 px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                isActive
                  ? 'bg-[#1C1B1A] text-[#FAF7F2]'
                  : 'text-stone-700 hover:bg-[#FAF7F2] hover:text-stone-900'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Icon
                  className={`w-4 h-4 shrink-0 ${
                    isActive ? 'text-[#D4AF37]' : 'text-stone-500'
                  }`}
                />
                <span className="truncate">{label}</span>
              </span>

              {isNotifications && unreadCount > 0 && (
                <span
                  className={`min-w-[20px] h-5 px-1.5 inline-flex items-center justify-center rounded-full text-[11px] font-bold shrink-0 ${
                    isActive
                      ? 'bg-[#D4AF37] text-[#1C1B1A]'
                      : 'bg-[#1C1B1A] text-[#D4AF37]'
                  }`}
                >
                  {unreadCount > 99 ? '99+' : unreadCount}
                </span>
              )}
            </Link>
          );
        })}
      </nav>

      <div className="mt-auto pt-4">
        <SidebarUserCard />
      </div>
    </aside>
  );
}