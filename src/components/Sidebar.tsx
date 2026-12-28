'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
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
  const [storeId, setStoreId] = useState<string | null>(null);
  const [storeLabel, setStoreLabel] = useState<string>('Mumbai • Delhi • Vadodara');
  const [unreadCount, setUnreadCount] = useState<number>(0);
  const meLoadedRef = useRef(false);
  const inFlightRef = useRef(false);

  const isAuthRoute = AUTH_ROUTES.includes(pathname);

  useEffect(() => {
    if (isAuthRoute || meLoadedRef.current) return;
    meLoadedRef.current = true;

    fetch('/api/me', { cache: 'no-store', credentials: 'include' })
      .then((res) => res.text())
      .then((raw) => {
        if (!raw) return;
        const data = JSON.parse(raw);
        if (data?.profile?.role) {
          setRole(data.profile.role);
        }
        if (data?.profile?.storeId) {
          setStoreId(data.profile.storeId);
        }
        setStoreLabel(formatStoreLabel(data?.profile?.storeId));
      })
      .catch(() => {
        meLoadedRef.current = false;
      });
  }, [isAuthRoute]);

  const fetchUnreadCount = useCallback(async () => {
    if (isAuthRoute) return;
    if (typeof document !== 'undefined' && document.visibilityState !== 'visible') {
      return;
    }
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    try {
      const params = new URLSearchParams();
      if (storeId) params.set('storeId', storeId);
      if (role) params.set('role', role);
      const qs = params.toString();

      const res = await fetch(`/api/notifications${qs ? `?${qs}` : ''}`, {
        cache: 'no-store',
        credentials: 'include',
      });
      const raw = await res.text();
      const data = raw ? JSON.parse(raw) : {};
      if (res.ok && Array.isArray(data.notifications)) {
        if (typeof data.unreadCount === 'number') {
          setUnreadCount(data.unreadCount);
        } else {
          const uniqueById = new Map<string, { isRead?: boolean }>();
          for (const n of data.notifications as Array<{ id?: string; isRead?: boolean }>) {
            if (n.id) uniqueById.set(n.id, n);
          }
          const count = Array.from(uniqueById.values()).filter((n) => !n.isRead).length;
          setUnreadCount(count);
        }
      }
    } catch {
      // Ignore transient polling errors
    } finally {
      inFlightRef.current = false;
    }
  }, [isAuthRoute, role, storeId]);

  useEffect(() => {
    if (isAuthRoute) return;

    void fetchUnreadCount();
    const timer = setInterval(() => void fetchUnreadCount(), 15000);
    let syncTimeout: ReturnType<typeof setTimeout> | null = null;

    const onSync = () => {
      if (syncTimeout) clearTimeout(syncTimeout);
      syncTimeout = setTimeout(() => void fetchUnreadCount(), 300);
    };

    const onCleared = (ev: Event) => {
      if (syncTimeout) clearTimeout(syncTimeout);
      const detail = (ev as CustomEvent<{ unreadCount?: number }>).detail;
      setUnreadCount(typeof detail?.unreadCount === 'number' ? detail.unreadCount : 0);
    };

    window.addEventListener('notifications-updated', onSync);
    window.addEventListener('notifications-cleared', onCleared);

    return () => {
      clearInterval(timer);
      if (syncTimeout) clearTimeout(syncTimeout);
      window.removeEventListener('notifications-updated', onSync);
      window.removeEventListener('notifications-cleared', onCleared);
    };
  }, [fetchUnreadCount, isAuthRoute]);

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