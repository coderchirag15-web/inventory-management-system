'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { createBrowserClient } from '@supabase/ssr';
import { Crown, Lock, Mail } from 'lucide-react';

export default function OwnerLoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleOwnerLogin = async (e: React.FormEvent) => {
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
        profile?: { role?: string };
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

      if (meData?.profile?.role !== 'OWNER_ADMIN') {
        await supabase.auth.signOut();
        setError('Access denied: This portal is restricted to Owner / HQ Admin accounts.');
        setLoading(false);
        return;
      }

      window.location.assign('/');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.');
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#1C1B1A] px-4">
      <div className="w-full max-w-md rounded-2xl border border-stone-800 bg-stone-900 p-7 shadow-xl space-y-5 text-[#FAF7F2]">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-[#D4AF37]/15 border border-[#D4AF37]/40 flex items-center justify-center">
            <Crown className="w-5 h-5 text-[#D4AF37]" />
          </div>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-widest text-[#D4AF37]">
              Amrin Khan • Executive Control
            </p>
            <h1 className="text-xl font-bold">Owner / HQ Admin Portal</h1>
          </div>
        </div>

        <p className="text-xs text-stone-400">
          Full authority over All-India stock, staff role approvals, bulk catalog imports, and audit ledgers.
        </p>

        <form onSubmit={handleOwnerLogin} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-stone-300 mb-1">
              Owner Email
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-stone-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="owner@amrinkhanpret.com"
                className="w-full rounded-xl border border-stone-700 bg-stone-800 pl-9 pr-3 py-2.5 text-sm text-white focus:outline-none focus:ring-2 focus:ring-[#D4AF37]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-stone-300 mb-1">
              Password
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-stone-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••••••"
                className="w-full rounded-xl border border-stone-700 bg-stone-800 pl-9 pr-3 py-2.5 text-sm text-white focus:outline-none focus:ring-2 focus:ring-[#D4AF37]"
              />
            </div>
          </div>

          {error && (
            <p className="rounded-lg border border-red-800 bg-red-950/60 px-3 py-2 text-xs text-red-300">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-xl bg-[#D4AF37] py-2.5 text-sm font-semibold text-stone-950 hover:bg-[#c5a02f] disabled:opacity-50"
          >
            {loading ? 'Verifying HQ Credentials...' : 'Enter Owner Control Panel'}
          </button>
        </form>

        <div className="pt-3 border-t border-stone-800 flex items-center justify-between text-xs text-stone-400">
          <Link href="/login" className="hover:text-white">
            ← Store Manager / Staff Login
          </Link>
          <Link href="/signup" className="hover:text-white">
            Staff Registration
          </Link>
        </div>
      </div>
    </div>
  );
}