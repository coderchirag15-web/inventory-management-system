'use client';

import { useEffect, useState } from 'react';
import { ShieldCheck, Users } from 'lucide-react';

interface TeamMember {
  id: string;
  email: string;
  fullName: string | null;
  role: 'OWNER_ADMIN' | 'STORE_MANAGER' | 'STORE_STAFF';
  storeId: string | null;
  storeName: string | null;
}

const STORES = [
  { id: '', label: 'All Stores (HQ)' },
  { id: 'mumbai', label: 'Mumbai Studio' },
  { id: 'delhi', label: 'Delhi Studio' },
  { id: 'vadodara', label: 'Vadodara Boutique' },
];

const ROLES: Array<'OWNER_ADMIN' | 'STORE_MANAGER' | 'STORE_STAFF'> = [
  'OWNER_ADMIN',
  'STORE_MANAGER',
  'STORE_STAFF',
];

export default function TeamAccessPage() {
  const [members, setMembers] = useState<TeamMember[]>([]);
  const [error, setError] = useState('');
  const [savingId, setSavingId] = useState<string | null>(null);
  const [toast, setToast] = useState('');

  const loadMembers = async () => {
    setError('');
    const res = await fetch('/api/team');
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || 'Unable to load team members.');
      return;
    }
    setMembers(data.members ?? []);
  };

  useEffect(() => {
    void loadMembers();
  }, []);

  const handleSave = async (member: TeamMember) => {
    setSavingId(member.id);
    setToast('');
    try {
      const res = await fetch('/api/team', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: member.id,
          role: member.role,
          storeId: member.storeId,
          fullName: member.fullName,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Failed to update role.');
      } else {
        setToast(`Updated ${member.email}`);
        void loadMembers();
      }
    } finally {
      setSavingId(null);
    }
  };

  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-widest text-[#9A7838]">
          Access Control
        </p>
        <h1 className="text-2xl font-bold text-stone-900">Team & Store Permissions</h1>
        <p className="text-sm text-stone-600 mt-1">
          Assign store managers and counter staff across Mumbai Studio, Delhi Studio, and Vadodara Boutique.
        </p>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">
          {error}
        </div>
      )}

      {toast && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-800">
          {toast}
        </div>
      )}

      <div className="rounded-xl border border-stone-200 bg-white overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-stone-200 bg-[#FAF7F2]">
          <div className="flex items-center gap-2 text-sm font-semibold text-stone-900">
            <Users className="w-4 h-4 text-[#9A7838]" />
            <span>Active Store Accounts ({members.length})</span>
          </div>
          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-stone-600">
            <ShieldCheck className="w-3.5 h-3.5 text-[#9A7838]" />
            OWNER_ADMIN Only
          </span>
        </div>

        <div className="divide-y divide-stone-200">
          {members.map((m) => (
            <div
              key={m.id}
              className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="min-w-0">
                <p className="text-sm font-semibold text-stone-900 truncate">
                  {m.fullName || m.email}
                </p>
                <p className="text-xs text-stone-500 truncate">{m.email}</p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={m.storeId ?? ''}
                  onChange={(e) =>
                    setMembers((prev) =>
                      prev.map((row) =>
                        row.id === m.id ? { ...row, storeId: e.target.value || null } : row
                      )
                    )
                  }
                  className="rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs text-stone-800"
                >
                  {STORES.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label}
                    </option>
                  ))}
                </select>

                <select
                  value={m.role}
                  onChange={(e) =>
                    setMembers((prev) =>
                      prev.map((row) =>
                        row.id === m.id
                          ? {
                              ...row,
                              role: e.target.value as TeamMember['role'],
                            }
                          : row
                      )
                    )
                  }
                  className="rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs font-medium text-stone-800"
                >
                  {ROLES.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  disabled={savingId === m.id}
                  onClick={() => void handleSave(m)}
                  className="px-3 py-1.5 rounded-lg bg-[#1C1B1A] text-[#FAF7F2] text-xs font-medium hover:bg-stone-800 disabled:opacity-50"
                >
                  {savingId === m.id ? 'Saving...' : 'Save'}
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}