'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Bell, CheckCheck, RefreshCw, UserPlus } from 'lucide-react';
import { Role } from '@/lib/types';
import { useInventory } from '@/lib/mockStore';

interface RoleNotification {
  id: string;
  title: string;
  message: string;
  transferId?: string | null;
  recipientRole: Role;
  recipientStoreId?: string | null;
  storeBadge?: string | null;
  canApprove?: boolean;
  isRead: boolean;
  createdAt: string;
}

const STORE_LABELS: Record<string, string> = {
  'store-mum': 'Mumbai Studio',
  'store-del': 'Delhi Studio',
  'store-vad': 'Vadodara Boutique',
};

function dedupeNotifications(list: RoleNotification[]): RoleNotification[] {
  return Array.from(
    new Map(
      list.map((n) => [
        `${String(n.title ?? '').trim().toLowerCase()}|${String(n.message ?? '')
          .trim()
          .toLowerCase()}`,
        n,
      ])
    ).values()
  );
}

export default function NotificationsPage() {
  const { activeStoreId, currentRole } = useInventory();
  const [role, setRole] = useState<Role | null>(currentRole ?? null);
  const [notifications, setNotifications] = useState<RoleNotification[]>([]);
  const [loading, setLoading] = useState(true);
  const [markingRead, setMarkingRead] = useState(false);

  const loadNotifications = useCallback(async () => {
    try {
      const params = new URLSearchParams();
      if (activeStoreId) params.set('storeId', activeStoreId);
      if (currentRole) params.set('role', currentRole);
      const qs = params.toString();

      const res = await fetch(`/api/notifications${qs ? `?${qs}` : ''}`, {
        cache: 'no-store',
        credentials: 'include',
      });
      const text = await res.text();
      const data = text ? JSON.parse(text) : {};
      if (res.ok) {
        const list = Array.isArray(data.notifications) ? data.notifications : [];
        const unreadOnly = list.filter((n: RoleNotification) => !n.isRead);
        setNotifications(dedupeNotifications(unreadOnly));
        if (data.role) setRole(data.role);
        else if (currentRole) setRole(currentRole);
        window.dispatchEvent(new Event('notifications-updated'));
      }
    } finally {
      setLoading(false);
    }
  }, [activeStoreId, currentRole]);

  useEffect(() => {
    void loadNotifications();
    const timer = setInterval(() => void loadNotifications(), 10000);
    return () => clearInterval(timer);
  }, [loadNotifications]);

  const handleMarkAllRead = async () => {
    if (markingRead) return;
    setMarkingRead(true);

    setNotifications([]);
    window.dispatchEvent(
      new CustomEvent('notifications-cleared', { detail: { unreadCount: 0 } })
    );

    try {
      const params = new URLSearchParams();
      if (activeStoreId) params.set('storeId', activeStoreId);
      if (currentRole) params.set('role', currentRole);
      const qs = params.toString();

      const res = await fetch(`/api/notifications${qs ? `?${qs}` : ''}`, {
        method: 'PATCH',
        credentials: 'include',
      });

      if (!res.ok) {
        await loadNotifications();
        return;
      }

      window.dispatchEvent(new Event('notifications-updated'));
    } catch {
      await loadNotifications();
    } finally {
      setMarkingRead(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-stone-900">Alerts &amp; Notifications</h1>
          <p className="text-sm text-stone-600">
            {role === 'OWNER_ADMIN'
              ? 'Read-only alerts for portal access requests and inter-store challan updates. Manage actions from Inter-Store Transfers.'
              : 'Read-only challan alerts. Approve, dispatch, scan, and confirm deliveries from Inter-Store Transfers.'}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void loadNotifications()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-stone-300 bg-[#FAF7F2] text-xs font-semibold text-stone-800 hover:bg-stone-100"
          >
            <RefreshCw className="w-3.5 h-3.5 text-stone-600" />
            Refresh
          </button>

          <button
            type="button"
            disabled={markingRead}
            onClick={() => void handleMarkAllRead()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-stone-300 bg-white text-xs font-semibold text-stone-800 hover:bg-stone-50 disabled:opacity-60"
          >
            <CheckCheck className="w-4 h-4 text-[#9A7838]" />
            {markingRead ? 'Clearing...' : 'Mark All Read'}
          </button>
        </div>
      </div>

      <div className="space-y-3">
        {loading && notifications.length === 0 ? (
          <div className="rounded-2xl border border-stone-200 bg-white p-6 text-sm text-stone-500">
            Loading alerts...
          </div>
        ) : notifications.length === 0 ? (
          <div className="rounded-2xl border border-stone-200 bg-white p-6 text-sm text-stone-500">
            No notifications yet.
          </div>
        ) : (
          notifications.map((n) => {
            const isSignupRequest =
              !n.transferId && n.title.startsWith('New Portal Access Request');
            const badgeLabel =
              n.storeBadge ||
              (n.recipientStoreId ? STORE_LABELS[n.recipientStoreId] : undefined);

            return (
              <div
                key={n.id}
                className="rounded-2xl border border-stone-200/90 bg-white px-5 py-4 shadow-xs flex flex-wrap items-start justify-between gap-3"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2.5">
                    {isSignupRequest ? (
                      <UserPlus className="h-4 w-4 shrink-0 text-amber-600" />
                    ) : (
                      <Bell className="h-4 w-4 shrink-0 text-amber-600" />
                    )}
                    <h3 className="text-sm font-semibold text-stone-900">{n.title}</h3>
                    {badgeLabel ? (
                      <span className="rounded-full border border-stone-200 bg-stone-50 px-2.5 py-0.5 text-xs font-medium text-stone-700">
                        {badgeLabel}
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-stone-600">{n.message}</p>
                  <p className="mt-1.5 text-[11px] text-stone-400">
                    {n.createdAt ? new Date(n.createdAt).toLocaleString('en-IN') : ''}
                  </p>
                </div>

                {isSignupRequest && role === 'OWNER_ADMIN' && (
                  <Link
                    href="/team"
                    className="shrink-0 px-3 py-1.5 rounded-lg bg-[#1C1B1A] text-[#FAF7F2] text-xs font-medium hover:bg-stone-800"
                  >
                    Review in Team
                  </Link>
                )}

                {n.transferId && (
                  <Link
                    href="/transfers"
                    className="shrink-0 px-3 py-1.5 rounded-lg border border-stone-300 bg-[#FAF7F2] text-stone-800 text-xs font-medium hover:bg-stone-100"
                  >
                    Open Transfers
                  </Link>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}