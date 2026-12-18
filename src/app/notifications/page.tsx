'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Bell, CheckCheck, Eye, RefreshCw, UserPlus } from 'lucide-react';
import { Role } from '@/lib/types';

interface RoleNotification {
  id: string;
  title: string;
  message: string;
  transferId?: string | null;
  recipientRole: Role;
  recipientStoreId?: string | null;
  canApprove?: boolean;
  isRead: boolean;
  createdAt: string;
}

export default function NotificationsPage() {
  const [role, setRole] = useState<Role | null>(null);
  const [notifications, setNotifications] = useState<RoleNotification[]>([]);
  const [loading, setLoading] = useState(true);

  const loadNotifications = useCallback(async () => {
    try {
      const res = await fetch('/api/notifications', { cache: 'no-store' });
      const text = await res.text();
      const data = text ? JSON.parse(text) : {};
      if (res.ok) {
        setNotifications(data.notifications ?? []);
        if (data.role) setRole(data.role);
        window.dispatchEvent(new Event('notifications-updated'));
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadNotifications();
    const timer = setInterval(() => void loadNotifications(), 10000);
    return () => clearInterval(timer);
  }, [loadNotifications]);

  const handleMarkAllRead = async () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    await fetch('/api/notifications', { method: 'PATCH' }).catch(() => {});
    window.dispatchEvent(new Event('notifications-updated'));
  };

  return (
    <div className="space-y-6 max-w-3xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-stone-900">Alerts & Notifications</h1>
          <p className="text-sm text-stone-600">
            {role === 'OWNER_ADMIN'
              ? 'Portal access requests, Vadodara HQ approvals/dispatches, and branch transfer logs.'
              : 'Branch challan alerts. Approve incoming challans and scan QR / SKU codes to confirm deliveries.'}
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
            onClick={() => void handleMarkAllRead()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-stone-300 bg-white text-xs font-semibold text-stone-800 hover:bg-stone-50"
          >
            <CheckCheck className="w-4 h-4 text-[#9A7838]" />
            Mark All Read
          </button>
        </div>
      </div>

      <div className="bg-white border border-stone-200 rounded-xl divide-y divide-stone-100">
        {loading && notifications.length === 0 ? (
          <p className="p-6 text-sm text-stone-500">Loading alerts...</p>
        ) : notifications.length === 0 ? (
          <p className="p-6 text-sm text-stone-500">No notifications yet.</p>
        ) : (
          notifications.map((n) => {
            const isSignupRequest = !n.transferId && n.title.startsWith('New Portal Access Request');
            const lowerTitle = n.title.toLowerCase();
            const isScanStep = lowerTitle.includes('scan') || lowerTitle.includes('dispatched');
            const isDispatchStep = lowerTitle.includes('ready to dispatch');

            return (
              <div
                key={n.id}
                className={`p-4 flex flex-wrap items-start justify-between gap-3 ${
                  n.isRead ? 'bg-white' : 'bg-amber-50/60'
                }`}
              >
                <div className="flex items-start gap-3 flex-1 min-w-0">
                  {isSignupRequest ? (
                    <UserPlus className="w-4 h-4 text-[#9A7838] mt-1 shrink-0" />
                  ) : (
                    <Bell className="w-4 h-4 text-[#9A7838] mt-1 shrink-0" />
                  )}
                  <div className="flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-semibold text-stone-900">{n.title}</p>
                      {n.transferId && !n.canApprove && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-stone-100 px-2 py-0.5 text-[10px] font-semibold text-stone-600">
                          <Eye className="w-3 h-3" />
                          View Only
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-stone-600 mt-0.5">{n.message}</p>
                    <p className="text-[11px] text-stone-400 mt-1">
                      {n.createdAt ? new Date(n.createdAt).toLocaleString('en-IN') : ''}
                    </p>
                  </div>
                </div>

                {isSignupRequest && role === 'OWNER_ADMIN' && (
                  <Link
                    href="/team"
                    className="shrink-0 px-3 py-1.5 rounded-lg bg-[#1C1B1A] text-[#FAF7F2] text-xs font-medium hover:bg-stone-800"
                  >
                    Review in Team
                  </Link>
                )}

                {n.transferId && n.canApprove && (
                  <Link
                    href={isScanStep ? `/transfers/${n.transferId}/receive` : '/transfers'}
                    className="shrink-0 px-3.5 py-1.5 rounded-lg bg-[#c2a764] text-[#1C1B1A] text-xs font-bold hover:opacity-95"
                  >
                    {isScanStep
                      ? 'Scan & Confirm'
                      : isDispatchStep
                      ? 'Go to Dispatch'
                      : 'Approve Challan'}
                  </Link>
                )}

                {n.transferId && !n.canApprove && (
                  <Link
                    href={`/transfers/${n.transferId}/challan`}
                    className="shrink-0 px-3 py-1.5 rounded-lg border border-stone-300 bg-[#FAF7F2] text-stone-800 text-xs font-medium hover:bg-stone-100"
                  >
                    View Challan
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