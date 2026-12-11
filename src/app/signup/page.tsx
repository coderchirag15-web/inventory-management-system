'use client';

import { useState } from 'react';
import Link from 'next/link';
import { createBrowserClient } from '@supabase/ssr';
import { CheckCircle2, Lock, Mail, ScanLine, Store, User } from 'lucide-react';

type SignupRole = 'STORE_MANAGER' | 'STORE_STAFF';

const STORES = [
  { id: 'mumbai', label: 'Mumbai Studio' },
  { id: 'delhi', label: 'Delhi Studio' },
  { id: 'vadodara', label: 'Vadodara Boutique' },
];

export default function StaffSignupPage() {
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [requestedRole, setRequestedRole] = useState<SignupRole>('STORE_STAFF');
  const [storeId, setStoreId] = useState('mumbai');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [submitted, setSubmitted] = useState(false);

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      const supabase = createBrowserClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
      );

      const { error: signUpError } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          data: {
            full_name: fullName.trim(),
            requested_role: requestedRole,
            store_id: storeId,
          },
        },
      });

      if (signUpError) {
        setError(signUpError.message);
        setLoading(false);
        return;
      }

      // Sign out immediately so unapproved sessions stay locked until Owner approves
      await supabase.auth.signOut();
      setSubmitted(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create account.');
    } finally {
      setLoading(false);
    }
  };

  if (submitted) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#FAF7F2] px-4">
        <div className="w-full max-w-md rounded-2xl border border-stone-200 bg-white p-7 shadow-sm space-y-4 text-center">
          <CheckCircle2 className="w-10 h-10 text-emerald-600 mx-auto" />
          <h1 className="text-xl font-bold text-stone-900">
            Access Request Submitted
          </h1>
          <p className="text-xs text-stone-600 leading-relaxed">
            Your registration for{' '}
            <strong className="text-stone-900">
              {requestedRole === 'STORE_MANAGER' ? 'Store Manager' : 'Store Staff'}
            </strong>{' '}
            at{' '}
            <strong className="text-stone-900">
              {STORES.find((s) => s.id === storeId)?.label}
            </strong>{' '}
            is now <span className="font-semibold text-amber-800">Pending Owner Approval</span>.
            Once HQ approves your profile, sign in at the Store Portal.
          </p>
          <Link
            href="/login"
            className="inline-block w-full rounded-xl bg-[#1C1B1A] py-2.5 text-sm font-semibold text-[#FAF7F2] hover:bg-stone-800"
          >
            Go to Store Sign In
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#FAF7F2] px-4 py-8">
      <div className="w-full max-w-md rounded-2xl border border-stone-200 bg-white p-7 shadow-sm space-y-5">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-widest text-[#9A7838]">
            Amrin Khan • Team Onboarding
          </p>
          <h1 className="text-2xl font-bold text-stone-900 mt-1">
            Create Store Account
          </h1>
          <p className="text-xs text-stone-500 mt-0.5">
            Register as Store Manager or Store Staff (requires Owner / HQ verification)
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => setRequestedRole('STORE_MANAGER')}
            className={`flex flex-col items-start gap-1 rounded-xl border p-3 text-left transition-colors ${
              requestedRole === 'STORE_MANAGER'
                ? 'border-[#1C1B1A] bg-[#1C1B1A] text-[#FAF7F2]'
                : 'border-stone-200 bg-[#FAF7F2] text-stone-700 hover:border-stone-300'
            }`}
          >
            <Store
              className={`w-4 h-4 ${
                requestedRole === 'STORE_MANAGER' ? 'text-[#D4AF37]' : 'text-stone-500'
              }`}
            />
            <span className="text-xs font-semibold">Store Manager</span>
            <span className="text-[10px] opacity-80">
              Transfers, challans & branch stock
            </span>
          </button>

          <button
            type="button"
            onClick={() => setRequestedRole('STORE_STAFF')}
            className={`flex flex-col items-start gap-1 rounded-xl border p-3 text-left transition-colors ${
              requestedRole === 'STORE_STAFF'
                ? 'border-[#1C1B1A] bg-[#1C1B1A] text-[#FAF7F2]'
                : 'border-stone-200 bg-[#FAF7F2] text-stone-700 hover:border-stone-300'
            }`}
          >
            <ScanLine
              className={`w-4 h-4 ${
                requestedRole === 'STORE_STAFF' ? 'text-[#D4AF37]' : 'text-stone-500'
              }`}
            />
            <span className="text-xs font-semibold">Store Staff</span>
            <span className="text-[10px] opacity-80">
              QR SKU scan & counter billing
            </span>
          </button>
        </div>

        <form onSubmit={handleSignup} className="space-y-3.5">
          <div>
            <label className="block text-xs font-medium text-stone-700 mb-1">
              Full Name
            </label>
            <div className="relative">
              <User className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="e.g. Riya Sharma"
                className="w-full rounded-xl border border-stone-300 bg-slate-100/70 pl-9 pr-3 py-2 text-sm text-stone-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#B69352]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-stone-700 mb-1">
              Assigned Branch
            </label>
            <select
              value={storeId}
              onChange={(e) => setStoreId(e.target.value)}
              className="w-full rounded-xl border border-stone-300 bg-slate-100/70 px-3 py-2 text-sm text-stone-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#B69352]"
            >
              {STORES.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>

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
                placeholder="staff@amrinkhanpret.com"
                className="w-full rounded-xl border border-stone-300 bg-slate-100/70 pl-9 pr-3 py-2 text-sm text-stone-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#B69352]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-stone-700 mb-1">
              Password (min 8 characters)
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="password"
                minLength={8}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••••••"
                className="w-full rounded-xl border border-stone-300 bg-slate-100/70 pl-9 pr-3 py-2 text-sm text-stone-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#B69352]"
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
            {loading ? 'Submitting Request...' : 'Request Store Account'}
          </button>
        </form>

        <div className="pt-2 border-t border-stone-200 flex items-center justify-between text-xs text-stone-600">
          <Link href="/login" className="font-medium text-stone-900 hover:underline">
            Already approved? Store Sign In →
          </Link>
          <Link href="/owner/login" className="text-[#9A7838] font-medium hover:underline">
            Owner / HQ Login
          </Link>
        </div>
      </div>
    </div>
  );
}