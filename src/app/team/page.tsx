'use client';

import { useEffect, useState } from 'react';
import { Check, Clock, ShieldCheck, Trash2, Users, X } from 'lucide-react';
import { AccountStatus, Role } from '@/lib/types';

interface TeamMember {
  id: string;
  email: string;
  fullName: string | null;
  role: Role;
  requestedRole: 'STORE_MANAGER' | 'STORE_STAFF' | null;
  status: AccountStatus;
  storeId: string | null;
  storeName: string | null;
}

const BRANCH_STORES = [
  { id: 'mumbai', label: 'Mumbai Studio' },
  { id: 'delhi', label: 'Delhi Studio' },
];

const ROLES: Role[] = ['OWNER_ADMIN', 'STORE_MANAGER', 'STORE_STAFF'];

export default function TeamAccessPage() {
  const [members, setMembers] = useState<TeamMember[]>([]);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [toast, setToast] = useState('');

  const loadMembers = async () => {
    setError('');
    const res = await fetch('/api/team', { cache: 'no-store' });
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

  const updateMember = async (
    member: TeamMember,
    overrides?: { role?: Role; status?: AccountStatus; storeId?: string | null }
  ) => {
    setBusyId(member.id);
    setError('');
    setToast('');
    try {
      const nextRole = overrides?.role ?? member.role;
      const nextStatus = overrides?.status ?? member.status;
      const nextStore =
        nextRole === 'OWNER_ADMIN'
          ? 'vadodara'
          : overrides?.storeId !== undefined
          ? overrides.storeId
          : member.storeId === 'vadodara'
          ? 'mumbai'
          : member.storeId;

      const res = await fetch('/api/team', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: member.id,
          role: nextRole,
          storeId: nextStore,
          status: nextStatus,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Failed to update account.');
      } else {
        setToast(`Updated ${member.email} (${nextRole} • ${nextStatus})`);
        void loadMembers();
      }
    } finally {
      setBusyId(null);
    }
  };

  const deleteMember = async (member: TeamMember) => {
    const confirmed = window.confirm(
      `Delete user ${member.fullName || member.email} (${member.email}) permanently?`
    );
    if (!confirmed) return;

    setBusyId(member.id);
    setError('');
    setToast('');
    try {
      const res = await fetch(`/api/team?id=${encodeURIComponent(member.id)}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Failed to delete user.');
      } else {
        setToast(`Deleted user ${member.email}`);
        void loadMembers();
      }
    } finally {
      setBusyId(null);
    }
  };

  const pendingMembers = members.filter((m) => m.status === 'PENDING');
  const activeMembers = members.filter((m) => m.status !== 'PENDING');

  return (
    <div className="max-w-5xl space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-widest text-[#9A7838]">
          Owner / HQ Control Panel
        </p>
        <h1 className="text-2xl font-bold text-stone-900">Team Approvals & Store Permissions</h1>
        <p className="text-sm text-stone-600 mt-1">
          Vadodara Boutique is fixed for Owner / HQ. Approve, assign, or delete Delhi & Mumbai staff and managers.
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

      {/* Pending Approval Queue */}
      {pendingMembers.length > 0 && (
        <div className="rounded-xl border border-amber-300 bg-amber-50/60 overflow-hidden">
          <div className="flex items-center justify-between px-5 py-3 border-b border-amber-200 bg-amber-100/70">
            <div className="flex items-center gap-2 text-sm font-semibold text-amber-950">
              <Clock className="w-4 h-4 text-amber-700" />
              <span>Pending Access Requests ({pendingMembers.length})</span>
            </div>
            <span className="text-[11px] font-medium text-amber-900">
              Verify branch & role before approving
            </span>
          </div>

          <div className="divide-y divide-amber-200">
            {pendingMembers.map((m) => (
              <div
                key={m.id}
                className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 bg-white"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <p className="text-sm font-semibold text-stone-900">
                      {m.fullName || m.email}
                    </p>
                    <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-semibold text-amber-900">
                      Requested:{' '}
                      {m.requestedRole === 'STORE_MANAGER' ? 'Store Manager' : 'Store Staff'}
                    </span>
                  </div>
                  <p className="text-xs text-stone-500">
                    {m.email} • Branch:{' '}
                    <strong className="text-stone-700">
                      {m.storeName || m.storeId || 'Mumbai Studio'}
                    </strong>
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={busyId === m.id}
                    onClick={() =>
                      void updateMember(m, { role: 'STORE_MANAGER', status: 'APPROVED' })
                    }
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#1C1B1A] text-[#FAF7F2] text-xs font-medium hover:bg-stone-800 disabled:opacity-50"
                  >
                    <Check className="w-3.5 h-3.5 text-[#D4AF37]" />
                    Approve as Manager
                  </button>

                  <button
                    type="button"
                    disabled={busyId === m.id}
                    onClick={() =>
                      void updateMember(m, { role: 'STORE_STAFF', status: 'APPROVED' })
                    }
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-stone-300 bg-[#FAF7F2] text-stone-900 text-xs font-medium hover:bg-stone-100 disabled:opacity-50"
                  >
                    <Check className="w-3.5 h-3.5 text-emerald-700" />
                    Approve as Staff
                  </button>

                  <button
                    type="button"
                    disabled={busyId === m.id}
                    onClick={() => void updateMember(m, { status: 'REJECTED' })}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-amber-300 bg-amber-50 text-amber-900 text-xs font-medium hover:bg-amber-100 disabled:opacity-50"
                  >
                    <X className="w-3.5 h-3.5" />
                    Reject
                  </button>

                  <button
                    type="button"
                    disabled={busyId === m.id}
                    onClick={() => void deleteMember(m)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-200 bg-red-50 text-red-700 text-xs font-medium hover:bg-red-100 disabled:opacity-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Delete
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Team Directory */}
      <div className="rounded-xl border border-stone-200 bg-white overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-stone-200 bg-[#FAF7F2]">
          <div className="flex items-center gap-2 text-sm font-semibold text-stone-900">
            <Users className="w-4 h-4 text-[#9A7838]" />
            <span>Team Directory ({activeMembers.length})</span>
          </div>
          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-stone-600">
            <ShieldCheck className="w-3.5 h-3.5 text-[#9A7838]" />
            OWNER_ADMIN Authority
          </span>
        </div>

        <div className="divide-y divide-stone-200">
          {activeMembers.map((m) => {
            const isOwner = m.role === 'OWNER_ADMIN';
            return (
              <div
                key={m.id}
                className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <p className="text-sm font-semibold text-stone-900 truncate">
                      {m.fullName || m.email}
                    </p>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        m.status === 'APPROVED'
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-red-100 text-red-800'
                      }`}
                    >
                      {m.status}
                    </span>
                  </div>
                  <p className="text-xs text-stone-500 truncate">{m.email}</p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {isOwner ? (
                    <span className="rounded-lg border border-[#D4AF37]/50 bg-[#FAF7F2] px-3 py-1.5 text-xs font-semibold text-stone-900">
                      Vadodara Boutique (Owner HQ)
                    </span>
                  ) : (
                    <select
                      value={m.storeId === 'vadodara' || !m.storeId ? 'mumbai' : m.storeId}
                      onChange={(e) =>
                        setMembers((prev) =>
                          prev.map((row) =>
                            row.id === m.id ? { ...row, storeId: e.target.value } : row
                          )
                        )
                      }
                      className="rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs text-stone-800"
                    >
                      {BRANCH_STORES.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.label}
                        </option>
                      ))}
                    </select>
                  )}

                  <select
                    value={m.role}
                    disabled={isOwner}
                    onChange={(e) =>
                      setMembers((prev) =>
                        prev.map((row) =>
                          row.id === m.id ? { ...row, role: e.target.value as Role } : row
                        )
                      )
                    }
                    className="rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs font-medium text-stone-800 disabled:opacity-70"
                  >
                    {ROLES.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>

                  <select
                    value={m.status}
                    disabled={isOwner}
                    onChange={(e) =>
                      setMembers((prev) =>
                        prev.map((row) =>
                          row.id === m.id
                            ? { ...row, status: e.target.value as AccountStatus }
                            : row
                        )
                      )
                    }
                    className="rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs text-stone-800 disabled:opacity-70"
                  >
                    <option value="APPROVED">APPROVED</option>
                    <option value="PENDING">PENDING</option>
                    <option value="REJECTED">REJECTED</option>
                  </select>

                  <button
                    type="button"
                    disabled={busyId === m.id}
                    onClick={() => void updateMember(m)}
                    className="px-3 py-1.5 rounded-lg bg-[#1C1B1A] text-[#FAF7F2] text-xs font-medium hover:bg-stone-800 disabled:opacity-50"
                  >
                    {busyId === m.id ? 'Saving...' : 'Save'}
                  </button>

                  {!isOwner && (
                    <button
                      type="button"
                      disabled={busyId === m.id}
                      onClick={() => void deleteMember(m)}
                      title="Delete user permanently"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-200 bg-red-50 text-red-700 text-xs font-medium hover:bg-red-100 disabled:opacity-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Delete
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}