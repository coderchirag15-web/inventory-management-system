'use client';

import { useState } from 'react';
import Link from 'next/link';
import { createBrowserClient } from '@supabase/ssr';
import { Lock, Mail, ScanLine, Store } from 'lucide-react';
import { ROLE_META } from '@/lib/rbac';
import { Role } from '@/lib/types';

export default function StoreLoginPage() {
  const [selectedRole, setSelectedRole] = useState<'STORE_MANAGER' | 'STORE_STAFF'>('STORE_MANAGER');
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
      const rawText = await meRes.text();

      let meData: {
        error?: string;
        profile?: {
          role?: Role;
          status?: 'PENDING' | 'APPROVED' | 'REJECTED';
          requestedRole?: 'STORE_MANAGER' | 'STORE_STAFF';
        };
      } = {};

      if (rawText) {
        try {
          meData = JSON.parse(rawText);
        } catch {
          await supabase.auth.signOut();
          setError(`Invalid server response from /api/me (HTTP ${meRes.status}).`);
          setLoading(false);
          return;
        }
      }

      if (!meRes.ok) {
        await supabase.auth.signOut();
        setError(meData?.error || `Profile lookup failed (HTTP ${meRes.status}).`);
        setLoading(false);
        return;
      }

      const profile = meData?.profile;

      if (profile?.role === 'OWNER_ADMIN') {
        window.location.assign('/');
        return;
      }

      if (profile?.status === 'PENDING') {
        await supabase.auth.signOut();
        setError(
          `Your account is awaiting Owner / HQ approval (requested: ${
            profile.requestedRole === 'STORE_MANAGER' ? 'Store Manager' : 'Store Staff'
          }). Ask HQ to approve your profile on the Team panel.`
        );
        setLoading(false);
        return;
      }

      if (profile?.status === 'REJECTED') {
        await supabase.auth.signOut();
        setError('Your access request was declined by HQ. Contact your Store Manager or Owner.');
        setLoading(false);
        return;
      }

      const actualRole: Role = profile?.role ?? 'STORE_STAFF';
      if (actualRole !== selectedRole) {
        await supabase.auth.signOut();
        setError(
          `Your approved role is ${ROLE_META[actualRole].label}. Switch the tab above to ${ROLE_META[actualRole].label} to sign in.`
        );
        setLoading(false);
        return;
      }

      window.location.assign(ROLE_META[actualRole].defaultHome);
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

        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => {
              setSelectedRole('STORE_MANAGER');
              setError('');
            }}
            className={`flex items-center justify-center gap-2 rounded-xl border py-2.5 text-xs font-semibold transition-colors ${
              selectedRole === 'STORE_MANAGER'
                ? 'border-[#1C1B1A] bg-[#1C1B1A] text-[#FAF7F2]'
                : 'border-stone-200 bg-[#FAF7F2] text-stone-700'
            }`}
          >
            <Store className="w-4 h-4 text-[#D4AF37]" />
            Store Manager
          </button>

          <button
            type="button"
            onClick={() => {
              setSelectedRole('STORE_STAFF');
              setError('');
            }}
            className={`flex items-center justify-center gap-2 rounded-xl border py-2.5 text-xs font-semibold transition-colors ${
              selectedRole === 'STORE_STAFF'
                ? 'border-[#1C1B1A] bg-[#1C1B1A] text-[#FAF7F2]'
                : 'border-stone-200 bg-[#FAF7F2] text-stone-700'
            }`}
          >
            <ScanLine className="w-4 h-4 text-[#D4AF37]" />
            Store Staff
          </button>
        </div>

        <p className="rounded-lg border border-stone-200 bg-[#FAF7F2] px-3 py-2 text-[11px] text-stone-600">
          <strong className="text-stone-900">{ROLE_META[selectedRole].label}:</strong>{' '}
          {ROLE_META[selectedRole].subtitle}
        </p>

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
            {loading ? 'Signing In...' : `Sign In as ${ROLE_META[selectedRole].label}`}
          </button>
        </form>

        <div className="pt-3 border-t border-stone-200 flex items-center justify-between text-xs text-stone-600">
          <Link href="/signup" className="font-medium text-stone-900 hover:underline">
            New Staff / Manager? Sign Up →
          </Link>
          <Link href="/owner/login" className="text-[#9A7838] font-semibold hover:underline">
            Owner / HQ Portal
          </Link>
        </div>
      </div>
    </div>
  );
}