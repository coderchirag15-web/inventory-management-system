'use client';

import { useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { createBrowserClient } from '@supabase/ssr';
import { Crown, Lock, Mail, ScanLine, Store } from 'lucide-react';
import { Role } from '@/lib/types';
import { ROLE_META } from '@/lib/rbac';

const ROLE_CARDS: Array<{
  role: Role;
  shortLabel: string;
  icon: typeof Crown;
}> = [
  { role: 'OWNER_ADMIN', shortLabel: 'Owner / HQ', icon: Crown },
  { role: 'STORE_MANAGER', shortLabel: 'Manager', icon: Store },
  { role: 'STORE_STAFF', shortLabel: 'Store Staff', icon: ScanLine },
];

export default function LoginPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextParam = searchParams.get('next');

  const [selectedRole, setSelectedRole] = useState<Role>('OWNER_ADMIN');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      const supabase = createBrowserClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
      );

      const { error: authError } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });

      if (authError) {
        setError(authError.message);
        setLoading(false);
        return;
      }

      const meRes = await fetch('/api/me', { cache: 'no-store' });
      const meData = await meRes.json();
      const actualRole: Role = meData?.profile?.role ?? 'STORE_STAFF';

      if (actualRole !== selectedRole) {
        await supabase.auth.signOut();
        setError(
          `This account is registered as ${ROLE_META[actualRole].label}. Switch the role tab above to ${ROLE_META[actualRole].label} to sign in.`
        );
        setLoading(false);
        return;
      }

      const destination =
        nextParam && nextParam !== '/login'
          ? nextParam
          : ROLE_META[actualRole].defaultHome;

      router.replace(destination);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.');
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#FAF7F2] px-4">
      <div className="w-full max-w-md rounded-2xl border border-stone-200 bg-white p-7 shadow-sm space-y-5">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-widest text-[#9A7838]">
            Amrin Khan • Retail Operations
          </p>
          <h1 className="text-2xl font-bold text-stone-900 mt-1">
            Store & Studio Sign In
          </h1>
          <p className="text-xs text-stone-500 mt-0.5">
            Mumbai Studio • Delhi Studio • Vadodara Boutique
          </p>
        </div>

        {/* 3-Role Selector */}
        <div className="space-y-2">
          <label className="block text-xs font-medium text-stone-700">
            Select Portal Role
          </label>
          <div className="grid grid-cols-3 gap-2">
            {ROLE_CARDS.map(({ role, shortLabel, icon: Icon }) => {
              const active = selectedRole === role;
              return (
                <button
                  key={role}
                  type="button"
                  onClick={() => {
                    setSelectedRole(role);
                    setError('');
                  }}
                  className={`flex flex-col items-center gap-1 rounded-xl border px-2.5 py-2.5 text-xs font-medium transition-colors ${
                    active
                      ? 'border-[#1C1B1A] bg-[#1C1B1A] text-[#FAF7F2]'
                      : 'border-stone-200 bg-[#FAF7F2] text-stone-700 hover:border-stone-300'
                  }`}
                >
                  <Icon
                    className={`w-4 h-4 ${
                      active ? 'text-[#D4AF37]' : 'text-stone-500'
                    }`}
                  />
                  <span>{shortLabel}</span>
                </button>
              );
            })}
          </div>
          <p className="rounded-lg border border-stone-200 bg-[#FAF7F2] px-3 py-2 text-[11px] text-stone-600">
            <strong className="text-stone-900">
              {ROLE_META[selectedRole].label}:
            </strong>{' '}
            {ROLE_META[selectedRole].subtitle}
          </p>
        </div>

        <form onSubmit={handleSignIn} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-stone-700 mb-1">
              Work Email
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@amrinkhanpret.com"
                className="w-full rounded-xl border border-stone-300 bg-slate-100/70 pl-9 pr-3 py-2.5 text-sm text-stone-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#B69352]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-stone-700 mb-1">
              Password
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••••••"
                className="w-full rounded-xl border border-stone-300 bg-slate-100/70 pl-9 pr-3 py-2.5 text-sm text-stone-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#B69352]"
              />
            </div>
          </div>

          {error && (
            <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-xl bg-[#1C1B1A] py-2.5 text-sm font-semibold text-[#FAF7F2] hover:bg-stone-800 disabled:opacity-50"
          >
            {loading
              ? 'Signing In...'
              : `Sign In as ${ROLE_META[selectedRole].label}`}
          </button>
        </form>
      </div>
    </div>
  );
}