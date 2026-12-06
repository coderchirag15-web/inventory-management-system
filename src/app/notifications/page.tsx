'use client';

import { Bell, CheckCheck } from 'lucide-react';
import { useInventory } from '@/lib/mockStore';

export default function NotificationsPage() {
  const { notifications, markAllNotificationsRead } = useInventory();

  return (
    <div className="space-y-6 max-w-3xl">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-stone-900">Owner & Admin Alerts</h1>
          <p className="text-sm text-stone-600">
            Automatic notifications triggered when transfers arrive at a store.
          </p>
        </div>

        <button
          type="button"
          onClick={markAllNotificationsRead}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-stone-300 bg-white text-xs font-semibold text-stone-800 hover:bg-stone-50"
        >
          <CheckCheck className="w-4 h-4 text-[#9A7838]" />
          Mark All Read
        </button>
      </div>

      <div className="bg-white border border-stone-200 rounded-xl divide-y divide-stone-100">
        {notifications.length === 0 ? (
          <p className="p-6 text-sm text-stone-500">No notifications yet.</p>
        ) : (
          notifications.map((n) => (
            <div
              key={n.id}
              className={`p-4 flex items-start gap-3 ${n.isRead ? 'bg-white' : 'bg-amber-50/50'}`}
            >
              <Bell className="w-4 h-4 text-[#9A7838] mt-1 shrink-0" />
              <div className="flex-1">
                <p className="text-sm font-semibold text-stone-900">{n.title}</p>
                <p className="text-xs text-stone-600 mt-0.5">{n.message}</p>
                <p className="text-[11px] text-stone-400 mt-1">{n.createdAt}</p>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}